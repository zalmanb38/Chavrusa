// Tests for the disabled recurring-seder arithmetic (src/lib/recurring-seder.ts).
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
  runInNewContext(outputText, { exports, Intl, Date, Map, Set, Object, Number, Math, String, Array, Error });
  return exports;
}
const lib = load("lib/recurring-seder.ts");
const plain = (v) => JSON.parse(JSON.stringify(v));
const base = { zone: "America/New_York", weekday: 1, startLocal: "20:00", minutes: 60, startsOn: "2026-01-01" };

test("the feature is on and only the match screen uses the module", () => {
  assert.equal(lib.RECURRING_SEDARIM_ENABLED, true);
  const grep = (p) => readFileSync(new URL("../src/" + p, import.meta.url), "utf8");
  assert.match(grep("components/RecurringSeder.tsx"), /recurring-seder/);
  for (const f of ["components/SessionCard.tsx", "components/ProposeSessionForm.tsx"]) {
    assert.doesNotMatch(grep(f), /recurring-seder/);
  }
});

test("weekly Monday 20:00 New York keeps its wall time across spring-forward", () => {
  const o = plain(lib.occurrences({ ...base, startsOn: "2026-03-01" }, "2026-03-01", 4));
  assert.deepEqual(o.map((x) => x.localDate), ["2026-03-02", "2026-03-09", "2026-03-16", "2026-03-23"]);
  assert.equal(o[0].startUtc, "2026-03-03T01:00:00.000Z"); // EST
  assert.equal(o[1].startUtc, "2026-03-10T00:00:00.000Z"); // EDT: UTC hour moves
});

test("a wall time inside the spring-forward gap moves to the gap's end", () => {
  const s = { ...base, weekday: 0, startLocal: "02:30", startsOn: "2026-03-01" };
  const o = plain(lib.occurrences(s, "2026-03-01", 2));
  assert.equal(o[1].localDate, "2026-03-08");
  assert.equal(o[1].dstGapShifted, true);
  assert.equal(o[1].startUtc, "2026-03-08T07:30:00.000Z"); // 03:30 EDT
});

test("a wall time repeated by fall-back takes the earlier one and is flagged", () => {
  const s = { ...base, weekday: 0, startLocal: "01:30", startsOn: "2026-10-25" };
  const o = plain(lib.occurrences(s, "2026-10-25", 2));
  assert.equal(o[1].localDate, "2026-11-01");
  assert.equal(o[1].dstAmbiguous, true);
  assert.equal(o[1].startUtc, "2026-11-01T05:30:00.000Z"); // first 1:30, EDT
});

test("Jerusalem and EU series follow their own transitions", () => {
  const j = plain(lib.occurrences({ ...base, zone: "Asia/Jerusalem", weekday: 0, startLocal: "21:00", startsOn: "2026-03-22" }, "2026-03-22", 2));
  assert.equal(j[0].startUtc, "2026-03-22T19:00:00.000Z"); // IST +2
  assert.equal(j[1].startUtc, "2026-03-29T18:00:00.000Z"); // IDT +3 after 27 Mar
});

test("skip, pause, move and end", () => {
  const s = { ...base, startsOn: "2026-06-01", skipped: ["2026-06-08"], pausedUntil: "2026-06-20", moved: { "2026-06-29": "2026-06-30T23:00:00.000Z" }, endsOn: "2026-07-13" };
  const o = plain(lib.occurrences(s, "2026-06-01", 10));
  assert.deepEqual(o.map((x) => x.localDate), ["2026-06-22", "2026-06-29", "2026-07-06"]);
  assert.equal(o[1].status, "moved");
  assert.equal(o[1].startUtc, "2026-06-30T23:00:00.000Z");
});

test("crossing midnight is reported", () => {
  const o = plain(lib.occurrences({ ...base, startLocal: "23:30", minutes: 90 }, "2026-06-01", 1));
  assert.equal(o[0].crossesMidnight, true);
  assert.equal(plain(lib.occurrences(base, "2026-06-01", 1))[0].crossesMidnight, false);
});

test("the other member's local time shifts when the zones' DST disagree", () => {
  const ny = plain(lib.occurrences({ ...base, weekday: 0, startLocal: "12:00", startsOn: "2026-03-01" }, "2026-03-01", 5));
  // Jerusalem springs forward 27 Mar, New York on 8 Mar: the gap weeks differ by one hour.
  const shifts = ny.map((x) => lib.localShiftFor(x, ny[0], "Asia/Jerusalem"));
  // 1 Mar both on standard; 8 Mar NY is on DST (Jerusalem not): 12:00 NY = 18:00 vs 19:00 in Jerusalem.
  assert.deepEqual(shifts, [0, -60, -60, -60, 0]);
});
