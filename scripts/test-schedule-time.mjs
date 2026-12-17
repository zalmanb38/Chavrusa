// Regression tests for src/lib/schedule-time.ts (proposing a study time).
// Each case sets the process zone, as the browser's zone decides how a
// datetime-local value is read.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function load(path) {
  const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, { exports, require: () => ({}), Date, Number, String });
  return exports;
}
const lib = load("lib/schedule-time.ts");
const now = new Date("2026-01-01T12:00:00Z");
const inZone = (tz, fn) => {
  const prev = process.env.TZ;
  process.env.TZ = tz;
  try { return fn(); } finally { process.env.TZ = prev; }
};
const parse = (v, tz = "America/New_York", at = now) => inZone(tz, () => lib.parseProposedTime(v, at));

test("a wall-clock time is read in the proposer's own zone", () => {
  assert.equal(parse("2026-12-20T19:00", "America/New_York").iso, "2026-12-21T00:00:00.000Z");
  assert.equal(parse("2026-12-20T19:00", "Asia/Jerusalem").iso, "2026-12-20T17:00:00.000Z");
  assert.equal(parse("2026-12-20T19:00", "Europe/Paris").iso, "2026-12-20T18:00:00.000Z");
  assert.equal(parse("2026-12-20T19:00", "Australia/Sydney").iso, "2026-12-20T08:00:00.000Z");
});

test("empty, malformed and impossible dates are rejected", () => {
  assert.equal(parse("").reason, "empty");
  assert.equal(parse("tomorrow").reason, "invalid");
  assert.equal(parse("2026-12-20").reason, "invalid");
  assert.equal(parse("2026-02-31T10:00").reason, "invalid");
  assert.equal(parse("2026-13-01T10:00").reason, "invalid");
  assert.equal(parse("2026-12-20T24:00").reason, "invalid");
});

test("past times and times more than a year out are rejected", () => {
  assert.equal(parse("2025-12-31T10:00").reason, "past");
  assert.equal(parse("2026-01-01T07:00", "America/New_York").reason, "past"); // == now
  assert.equal(parse("2027-02-01T10:00").reason, "too_far");
  assert.equal(parse("2026-01-01T07:01", "America/New_York").ok, true);
});

test("a wall time skipped by spring-forward does not exist", () => {
  assert.equal(parse("2026-03-08T02:30", "America/New_York").reason, "nonexistent");
  assert.equal(parse("2026-03-27T02:30", "Asia/Jerusalem").reason, "nonexistent");
  assert.equal(parse("2026-03-08T03:30", "America/New_York").ok, true);
});

test("a wall time repeated by fall-back is flagged and takes the earlier one", () => {
  const r = parse("2026-11-01T01:30", "America/New_York");
  assert.equal(r.ok, true);
  assert.equal(r.ambiguous, true);
  assert.equal(r.iso, "2026-11-01T05:30:00.000Z"); // EDT, the first 1:30
  assert.equal(parse("2026-11-01T02:30", "America/New_York").ambiguous, false);
});

test("a session across midnight keeps its instant in both zones", () => {
  // 23:30 in New York on 20 Dec is 06:30 the next morning in Jerusalem.
  const r = parse("2026-12-20T23:30", "America/New_York");
  assert.equal(r.iso, "2026-12-21T04:30:00.000Z");
  assert.equal(new Date(r.iso).toLocaleString("en-GB", { timeZone: "Asia/Jerusalem" }), "21/12/2026, 06:30:00");
});

test("input min/max values are local wall time and bracket now", () => {
  inZone("Asia/Jerusalem", () => {
    assert.equal(lib.localInputMin(now), "2026-01-01T14:01");
    assert.equal(lib.localInputMax(now).slice(0, 10), "2027-01-02");
  });
});

test("a stored proposal in the past cannot be confirmed", () => {
  assert.equal(lib.isSessionPast("2025-01-01T00:00:00Z", now), true);
  assert.equal(lib.isSessionPast("2026-06-01T00:00:00Z", now), false);
  assert.equal(lib.isSessionPast("garbage", now), true);
});

// The components are client code, so their guards are pinned at source level.
const read = (p) => readFileSync(new URL("../src/" + p, import.meta.url), "utf8");

test("SessionCard refuses stale actions and formats in the viewer's zone", () => {
  const src = read("components/SessionCard.tsx");
  assert.match(src, /\.eq\("status", "proposed"\)/);
  assert.match(src, /\.eq\("updated_at", session\.updated_at\)/);
  assert.match(src, /\.neq\("proposed_by", currentUserId\)/);
  assert.match(src, /useBrowserTimeZone/);
  assert.match(src, /timeZone,/);
});

test("ProposeSessionForm validates and guards double submit", () => {
  const src = read("components/ProposeSessionForm.tsx");
  assert.match(src, /parseProposedTime/);
  assert.match(src, /submitting\.current/);
  assert.doesNotMatch(src, /new Date\(scheduledAt\)/);
});
