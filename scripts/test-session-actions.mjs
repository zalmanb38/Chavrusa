// Regression tests: failed, stale and retried scheduling writes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const read = (p) => readFileSync(new URL("../src/" + p, import.meta.url), "utf8");
function load(path) {
  const { outputText } = ts.transpileModule(read(path), {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, { exports, Promise });
  return exports;
}
const { updateSession } = load("lib/session-actions.ts");

// A chainable fake of the supabase query builder; records the filters.
function fakeClient(result) {
  const calls = { filters: [], patch: null };
  const q = {
    eq(c, v) { calls.filters.push(["eq", c, v]); return q; },
    neq(c, v) { calls.filters.push(["neq", c, v]); return q; },
    select() { return q; },
    then(res, rej) {
      return (typeof result === "function" ? Promise.resolve().then(result) : Promise.resolve(result)).then(res, rej);
    },
  };
  return { calls, client: { from: () => ({ update(p) { calls.patch = p; return q; } }) } };
}
const session = { id: "s1", updated_at: "2026-12-17T06:00:00.123456+00:00" };

test("a saved write is ok and is filtered to the version the screen showed", async () => {
  const { client, calls } = fakeClient({ data: [{ id: "s1" }], error: null });
  assert.equal(await updateSession(client, session, "me", "counter", { status: "proposed" }), "ok");
  assert.deepEqual(calls.filters, [
    ["eq", "id", "s1"], ["eq", "status", "proposed"],
    ["eq", "updated_at", session.updated_at], ["neq", "proposed_by", "me"],
  ]);
});

test("withdrawing does not exclude your own proposal", async () => {
  const { client, calls } = fakeClient({ data: [{ id: "s1" }], error: null });
  await updateSession(client, session, "me", "cancel", { status: "cancelled" });
  assert.ok(!calls.filters.some((f) => f[0] === "neq"));
});

test("a database error is 'error', never success", async () => {
  const { client } = fakeClient({ data: null, error: { message: "boom" } });
  assert.equal(await updateSession(client, session, "me", "confirm", {}), "error");
});

test("a thrown network failure is 'error'", async () => {
  const { client } = fakeClient(() => { throw new Error("offline"); });
  assert.equal(await updateSession(client, session, "me", "counter", {}), "error");
});

test("zero rows updated is 'stale', not success", async () => {
  for (const data of [[], null]) {
    const { client } = fakeClient({ data, error: null });
    assert.equal(await updateSession(client, session, "me", "confirm", {}), "stale");
  }
});

test("SessionCard closes the editor and clears input only after confirmed success", () => {
  const src = read("components/SessionCard.tsx");
  const fn = src.slice(src.indexOf("async function handleCounterSubmit"), src.indexOf("const statusLabel"));
  // the clearing happens inside `if (ok)`, after the awaited result
  assert.match(fn, /const ok = await runUpdate\("counter"/);
  assert.match(fn, /if \(ok\) \{\s*setShowCounter\(false\);\s*setCounterTime\(""\);\s*\}/);
  assert.equal((fn.match(/setCounterTime\(""\)/g) || []).length, 1);
});

test("failures show the localized generic error and leave the editor alone", () => {
  const src = read("components/SessionCard.tsx");
  assert.match(src, /outcome === "error"[\s\S]{0,200}setError\(tAuth\("genericError"\)\);\s*return false;/);
  assert.doesNotMatch(src, /setError\(updateError|\.message\)/);
  assert.doesNotMatch(read("components/ProposeSessionForm.tsx"), /insertError\.message/);
});

test("stale outcomes refresh without notifying; only a saved write notifies, once", () => {
  const src = read("components/SessionCard.tsx");
  const run = src.slice(src.indexOf("async function runUpdate"), src.indexOf("async function handleCounterSubmit"));
  const staleAt = run.indexOf('outcome === "stale"');
  const firstNotify = run.indexOf("notify(");
  assert.ok(staleAt > 0 && firstNotify > staleAt, "notify comes after the stale/error returns");
  assert.match(run, /if \(inFlight\.current\) return false;/);
  assert.equal((run.match(/notify\(/g) || []).length, 2); // confirmed or counter, never both
});
