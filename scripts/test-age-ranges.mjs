import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const src = readFileSync(new URL("../src/lib/age-ranges.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const m = {};
runInNewContext(outputText, { exports: m, console: { error() {} } });

function client(rows, error = null) {
  const calls = [];
  return { calls, from(t) { return { select(c) { return { in(col, vals) { calls.push([t, c, col, vals]); return Promise.resolve({ data: rows, error }); } }; } }; } };
}

test("attachAgeRanges fills rows from the view in one read and blanks unknown ids", async () => {
  const c = client([{ id: "a", age_range: "31-35" }]);
  const rows = [{ id: "a" }, { id: "b" }, null, { id: "a" }];
  await m.attachAgeRanges(c, rows);
  assert.equal(c.calls.length, 1);
  assert.equal(c.calls[0][0], "profile_age_ranges");
  assert.equal(JSON.stringify(c.calls[0][3]), JSON.stringify(["a", "b"]));
  assert.equal(rows[0].age_range, "31-35");
  assert.equal(rows[1].age_range, "");
  assert.equal(rows[3].age_range, "31-35");
});

test("a failed read hides ages instead of revealing anything", async () => {
  const rows = [{ id: "a", age_range: "stale" }];
  await m.attachAgeRanges(client(null, { message: "boom" }), rows);
  assert.equal(rows[0].age_range, "");
});

test("idsWithAgeRange returns null without a filter, [] on failure, and ids otherwise", async () => {
  assert.equal(await m.idsWithAgeRange(client([]), []), null);
  assert.equal(JSON.stringify(await m.idsWithAgeRange(client(null, { m: 1 }), ["31-35"])), "[]");
  assert.equal(JSON.stringify(await m.idsWithAgeRange(client([{ id: "x" }]), ["31-35"])), '["x"]');
});

test("before 0071 exists the raw column is used so an own age range is not blanked and re-saved", async () => {
  const calls = [];
  const c = { from(t) { return { select() { return { in() { calls.push(t); return Promise.resolve(t === "profile_age_ranges" ? { data: null, error: { code: "PGRST205" } } : { data: [{ id: "a", age_range: "31-35" }], error: null }); } }; } }; } };
  const rows = [{ id: "a" }];
  await m.attachAgeRanges(c, rows);
  assert.equal(rows[0].age_range, "31-35");
  assert.equal(calls.join(","), "profile_age_ranges,profiles");
});

test("any other error stays closed and does not fall back to the raw column", async () => {
  const calls = [];
  const c = { from(t) { return { select() { return { in() { calls.push(t); return Promise.resolve({ data: null, error: { code: "42501" } }); } }; } }; } };
  const rows = [{ id: "a" }];
  await m.attachAgeRanges(c, rows);
  assert.equal(rows[0].age_range, "");
  assert.equal(calls.join(","), "profile_age_ranges");
});
