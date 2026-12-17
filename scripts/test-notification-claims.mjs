// Run with node --test scripts/test-notification-claims.mjs
// The app-side claim wrapper against a synthetic in-memory model of the
// database functions (tokens, bounded retries, interrupted and released
// claims), with simulated concurrent workers; plus how email/SMS failures
// are classified as confirmed non-dispatch versus ambiguous. The SQL itself
// runs on real Postgres in test-notification-claims-sql.mjs. No network, no
// real sends.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function load(path, requires = {}, extra = {}) {
  const src = readFileSync(new URL(`../src/${path}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(src, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  runInNewContext(outputText, { module: mod, exports: mod.exports, console: { error() {} },
    process: { env: {} }, AbortSignal, JSON, Number, Promise, ...extra,
    require: (n) => requires[n] ?? (() => { throw new Error("unexpected import " + n); })() });
  return mod.exports;
}
const claims = load("lib/notification-claims");

/** A model of public.claim_notification / finish_notification (0054). */
function fakeDb({ installed = true, failWith = null, maxAttempts = 3 } = {}) {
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
        if (!Number.isFinite(w) || w > clock || clock - w > 600000) return { data: [{ outcome: "stale", token: null }], error: null };
        let r = rows.get(a.p_key);
        if (!r) { r = { status: "claimed", at: clock, attempts: 1, token: randomUUID() }; rows.set(a.p_key, r); return { data: [{ outcome: "claimed", token: r.token }], error: null }; }
        const interrupted = r.status === "claimed" && clock - r.at > 120000;
        if (r.attempts < maxAttempts && (r.status === "released" || (a.p_retry_interrupted && interrupted))) {
          r.status = "claimed"; r.attempts++; r.at = clock; r.token = randomUUID();
          return { data: [{ outcome: "claimed", token: r.token }], error: null };
        }
        if (interrupted) r.status = a.p_retry_interrupted ? "exhausted" : "unknown";
        else if (r.status === "released" && r.attempts >= maxAttempts) r.status = "exhausted";
        return { data: [{ outcome: "duplicate", token: null }], error: null };
      }
      if (name === "finish_notification") {
        const r = rows.get(a.p_key);
        if (!r || r.token !== a.p_token || r.status !== "claimed") return { data: false, error: null };
        r.status = a.p_status; return { data: true, error: null };
      }
      throw new Error("unknown rpc " + name);
    },
  };
  return { admin, rows, tick, now: () => clock };
}
const iso = (ms) => new Date(ms).toISOString();
const fresh = (db) => iso(db.now() - 1000);

test("many concurrent workers: exactly one claims, and gets a token", async () => {
  const db = fakeDb();
  const req = { key: "connect_request:1:t", kind: "connect_request", writtenAt: fresh(db) };
  const out = await Promise.all(Array.from({ length: 25 }, () => claims.claimDurable(db.admin, req)));
  assert.equal(out.filter((o) => o.outcome === "claimed").length, 1);
  assert.ok(out.find((o) => o.outcome === "claimed").token);
  assert.equal(out.filter((o) => o.outcome === "duplicate").length, 24);
});

test("future-dated, old and malformed events are stale, never fresh", async () => {
  const db = fakeDb();
  for (const [key, writtenAt] of [["a", iso(db.now() + 60000)], ["b", iso(db.now() - 11 * 60000)], ["c", "garbage"]]) {
    assert.equal((await claims.claimDurable(db.admin, { key, kind: "x", writtenAt })).outcome, "stale");
  }
  assert.equal(db.rows.size, 0);
});

test("an old worker cannot finish or release a newer claim (attempt tokens)", async () => {
  const db = fakeDb();
  const req = { key: "r", kind: "report_alert", writtenAt: fresh(db), retryInterrupted: true };
  const old = await claims.claimDurable(db.admin, req);       // worker A claims, then stalls
  db.tick(3 * 60000);
  const mine = await claims.claimDurable(db.admin, { ...req, writtenAt: fresh(db) }); // worker B re-takes
  assert.equal(mine.outcome, "claimed");
  assert.notEqual(mine.token, old.token);
  assert.equal(await claims.finishDurable(db.admin, "r", old.token, "sent"), false, "stale token refused");
  assert.equal(db.rows.get("r").status, "claimed", "newer claim untouched");
  assert.equal(await claims.finishDurable(db.admin, "r", old.token, "released"), false, "old worker cannot release it either");
  assert.equal(await claims.finishDurable(db.admin, "r", mine.token, "sent"), true);
});

test("interrupted member send is never resent; it becomes unknown (review queue)", async () => {
  const db = fakeDb();
  const req = { key: "m", kind: "connect_request", writtenAt: fresh(db) };
  assert.equal((await claims.claimDurable(db.admin, req)).outcome, "claimed"); // worker dies
  db.tick(5 * 60000 - 2000);
  assert.equal((await claims.claimDurable(db.admin, { ...req, writtenAt: fresh(db) })).outcome, "duplicate");
  assert.equal(db.rows.get("m").status, "unknown");
});

test("retries are bounded across all attempts, interrupted or released", async () => {
  const db = fakeDb({ maxAttempts: 3 });
  const base = { key: "b", kind: "report_alert", retryInterrupted: true };
  let c = await claims.claimDurable(db.admin, { ...base, writtenAt: fresh(db) });
  await claims.finishDurable(db.admin, "b", c.token, "released");       // attempt 1: confirmed not sent
  c = await claims.claimDurable(db.admin, { ...base, writtenAt: fresh(db) });
  assert.equal(c.outcome, "claimed");                                    // attempt 2
  db.tick(3 * 60000);                                                    // attempt 2 stalls
  c = await claims.claimDurable(db.admin, { ...base, writtenAt: fresh(db) });
  assert.equal(c.outcome, "claimed");                                    // attempt 3 (interrupted re-take)
  await claims.finishDurable(db.admin, "b", c.token, "released");
  assert.equal((await claims.claimDurable(db.admin, { ...base, writtenAt: fresh(db) })).outcome, "duplicate", "3 attempts used");
  assert.equal(db.rows.get("b").status, "exhausted");
});

test("concurrent re-take of a released claim: one winner", async () => {
  const db = fakeDb();
  const req = { key: "p", kind: "connect_request", writtenAt: fresh(db) };
  const first = await claims.claimDurable(db.admin, req);
  await claims.finishDurable(db.admin, "p", first.token, "released");
  const out = await Promise.all(Array.from({ length: 12 }, () => claims.claimDurable(db.admin, req)));
  assert.equal(out.filter((o) => o.outcome === "claimed").length, 1);
});

test("fails closed: database error, throw, or functions not installed all mean 'unavailable'", async () => {
  const req = { key: "e", kind: "x", writtenAt: iso(Date.now()) };
  assert.equal((await claims.claimDurable(fakeDb({ failWith: { code: "XX000", message: "boom" } }).admin, req)).outcome, "unavailable");
  assert.equal((await claims.claimDurable({ rpc: async () => { throw new Error("network"); } }, req)).outcome, "unavailable");
  assert.equal((await claims.claimDurable(fakeDb({ installed: false }).admin, req)).outcome, "unavailable", "no in-process fallback");
  assert.equal(await claims.finishDurable({ rpc: async () => { throw new Error("n"); } }, "e", "t", "sent"), false);
});

test("what is recorded after a delivery: confirmed non-dispatch versus ambiguous", () => {
  const o = (r) => claims.outcomeFor({ emailSent: false, smsSent: false, failures: [], ...r });
  assert.equal(o({ emailSent: true }), "sent");
  assert.equal(o({ smsSent: true, failures: ["ambiguous"] }), "sent", "one channel delivered");
  assert.equal(o({}), "skipped");
  assert.equal(o({ failures: ["refused"] }), "failed");
  assert.equal(o({ failures: ["deferred"] }), "released");
  assert.equal(o({ failures: ["refused", "deferred"] }), "released");
  assert.equal(o({ failures: ["deferred", "ambiguous"] }), "unknown", "ambiguity wins");
});

// ---- provider failures are classified, not collapsed ----
const email = (fetchImpl, env = { RESEND_API_KEY: "k" }) =>
  load("lib/email", { "@/lib/site": { SUPPORT_EMAIL: "info@example.invalid" } },
    { fetch: fetchImpl, process: { env } });
const msg = { to: "a@example.invalid", subject: "s", text: "t" };

test("email: no key and 429 are retryable non-dispatch; 4xx refused; 5xx and network errors ambiguous", async () => {
  const res = (status) => async () => ({ ok: false, status, text: async () => "" });
  assert.equal((await email(async () => assert.fail("no call"), {}).sendEmail(msg)).dispatch, "deferred");
  assert.equal((await email(res(429)).sendEmail(msg)).dispatch, "deferred");
  assert.equal((await email(res(422)).sendEmail(msg)).dispatch, "refused");
  assert.equal((await email(res(500)).sendEmail(msg)).dispatch, "ambiguous");
  assert.equal((await email(async () => { throw new Error("socket hang up"); }).sendEmail(msg)).dispatch, "ambiguous");
  const ok = await email(async () => ({ ok: true, status: 200 })).sendEmail(msg);
  assert.deepEqual([ok.sent, ok.dispatch], [true, undefined]);
});
