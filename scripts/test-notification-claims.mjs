// Run with node --test scripts/test-notification-claims.mjs
// The app-side claim wrapper against a synthetic in-memory model of the
// database functions, with simulated concurrent workers and interrupted
// sends. (The SQL itself is tested on real Postgres in
// test-notification-claims-sql.mjs.) No network, no real sends.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function load(path, requires = {}) {
  const src = readFileSync(new URL(`../src/${path}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(src, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  runInNewContext(outputText, { module: mod, exports: mod.exports, console: { error() {} },
    require: (n) => requires[n] ?? (() => { throw new Error("unexpected import " + n); })() });
  return mod.exports;
}
const guard = load("lib/notify-guard");
const claims = load("lib/notification-claims", { "@/lib/notify-guard": guard });

/** A model of public.claim_notification / finish_notification. Each rpc
 *  yields to the event loop first, so concurrent workers interleave. */
function fakeDb({ installed = true, failWith = null } = {}) {
  const rows = new Map();
  let clock = Date.now();
  const tick = (ms) => { clock += ms; };
  const admin = {
    async rpc(name, a) {
      await new Promise((r) => setImmediate(r));
      if (failWith) return { data: null, error: failWith };
      if (!installed) return { data: null, error: { code: "PGRST202", message: "Could not find the function public." + name } };
      if (name === "claim_notification") {
        const w = new Date(a.p_written_at).getTime();
        if (!Number.isFinite(w) || w > clock || clock - w > 600000) return { data: "stale", error: null };
        if (!rows.has(a.p_key)) { rows.set(a.p_key, { status: "claimed", at: clock, attempts: 1 }); return { data: "claimed", error: null }; }
        const r = rows.get(a.p_key);
        if (r.status === "claimed" && clock - r.at > 120000) {
          if (a.p_retry_interrupted && r.attempts < 2) { r.attempts++; r.at = clock; return { data: "claimed", error: null }; }
          if (!a.p_retry_interrupted) r.status = "unknown";
        }
        return { data: "duplicate", error: null };
      }
      if (name === "finish_notification") {
        const r = rows.get(a.p_key);
        if (!r || r.status !== "claimed") return { data: false, error: null };
        if (a.p_status === "released") rows.delete(a.p_key); else r.status = a.p_status;
        return { data: true, error: null };
      }
      throw new Error("unknown rpc " + name);
    },
  };
  return { admin, rows, tick, now: () => clock };
}
const iso = (ms) => new Date(ms).toISOString();

test("many concurrent workers: exactly one claims", async () => {
  const db = fakeDb();
  const req = { key: "connect_request:1:t", kind: "connect_request", writtenAt: iso(db.now()) };
  const out = await Promise.all(Array.from({ length: 25 }, () => claims.claimDurable(db.admin, req)));
  assert.equal(out.filter((o) => o === "claimed").length, 1);
  assert.equal(out.filter((o) => o === "duplicate").length, 24);
});

test("future-dated and old events are stale, never fresh", async () => {
  const db = fakeDb();
  assert.equal(await claims.claimDurable(db.admin, { key: "a", kind: "x", writtenAt: iso(db.now() + 60000) }), "stale");
  assert.equal(await claims.claimDurable(db.admin, { key: "b", kind: "x", writtenAt: iso(db.now() - 11 * 60000) }), "stale");
  assert.equal(await claims.claimDurable(db.admin, { key: "c", kind: "x", writtenAt: "garbage" }), "stale");
  assert.equal(db.rows.size, 0);
  // and the in-process fallback agrees
  assert.equal(guard.withinNotifyWindow(iso(Date.now() + 60000)), false);
});

test("interrupted member send is never resent; it becomes unknown", async () => {
  const db = fakeDb();
  const req = { key: "m", kind: "connect_request", writtenAt: iso(db.now()) };
  assert.equal(await claims.claimDurable(db.admin, req), "claimed");   // worker 1 claims, then dies
  db.tick(5 * 60000 - 1000);
  assert.equal(await claims.claimDurable(db.admin, { ...req, writtenAt: iso(db.now() - 1000) }), "duplicate");
  assert.equal(db.rows.get("m").status, "unknown");
});

test("interrupted admin alert: one re-take among concurrent workers, then no more", async () => {
  const db = fakeDb();
  const req = { key: "r", kind: "report_alert", writtenAt: iso(db.now()), retryInterrupted: true };
  assert.equal(await claims.claimDurable(db.admin, req), "claimed");
  db.tick(3 * 60000);
  const fresh = { ...req, writtenAt: iso(db.now() - 1000) };
  const out = await Promise.all(Array.from({ length: 10 }, () => claims.claimDurable(db.admin, fresh)));
  assert.equal(out.filter((o) => o === "claimed").length, 1);
  db.tick(3 * 60000);
  assert.equal(await claims.claimDurable(db.admin, { ...fresh, writtenAt: iso(db.now() - 1000) }), "duplicate", "attempts exhausted");
});

test("finish: sent is final; released lets a repeat claim again", async () => {
  const db = fakeDb();
  const req = { key: "f", kind: "x", writtenAt: iso(db.now()) };
  assert.equal(await claims.claimDurable(db.admin, req), "claimed");
  await claims.finishDurable(db.admin, "f", "sent");
  assert.equal(await claims.claimDurable(db.admin, req), "duplicate");
  assert.equal(await claims.claimDurable(db.admin, { ...req, key: "g" }), "claimed");
  await claims.finishDurable(db.admin, "g", "released");
  assert.equal(await claims.claimDurable(db.admin, { ...req, key: "g" }), "claimed");
});

test("a database error sends nothing; finish never throws", async () => {
  const bad = fakeDb({ failWith: { code: "XX000", message: "boom" } });
  assert.equal(await claims.claimDurable(bad.admin, { key: "e", kind: "x", writtenAt: iso(Date.now()) }), "unavailable");
  await claims.finishDurable(bad.admin, "e", "sent"); // must not throw
  const throwing = { rpc: async () => { throw new Error("network"); } };
  assert.equal(await claims.claimDurable(throwing, { key: "e", kind: "x", writtenAt: iso(Date.now()) }), "unavailable");
  await claims.finishDurable(throwing, "e", "sent");
});

test("migration not applied yet: falls back to the in-process guard, still once per row state", async () => {
  guard.resetNotificationMemo();
  const db = fakeDb({ installed: false });
  const req = { key: "legacy", kind: "x", writtenAt: iso(Date.now()) };
  assert.equal(await claims.claimDurable(db.admin, req), "local");
  assert.equal(await claims.claimDurable(db.admin, req), "duplicate");
  assert.equal(await claims.claimDurable(db.admin, { ...req, key: "old", writtenAt: iso(Date.now() - 11 * 60000) }), "stale");
  assert.equal(await claims.claimDurable(db.admin, { ...req, key: "future", writtenAt: iso(Date.now() + 60000) }), "stale");
});
