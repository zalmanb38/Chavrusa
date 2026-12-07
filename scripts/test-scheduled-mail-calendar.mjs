import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { runInNewContext } from "node:vm";
const source = readFileSync(new URL("../src/lib/scheduled-mail-calendar.ts", import.meta.url), "utf8");
const exports = {};
runInNewContext(ts.transpileModule(source, {compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
}}).outputText, {exports});
const {scheduledMailGate, digestCalendarGate} = exports;

test("Diaspora restricted days, fasts, Purim, Chol Hamoed and Chanukah", () => {
  for (const [date, expected] of Object.entries({
    "2026-12-04":"restricted","2026-12-05":"restricted","2026-12-06":"allowed",
    "2026-12-20":"restricted","2026-03-02":"restricted","2026-03-03":"restricted",
    "2026-03-04":"restricted","2026-04-01":"restricted","2026-04-06":"restricted",
    "2026-04-09":"restricted","2026-05-21":"restricted","2026-07-23":"restricted",
    "2026-09-14":"restricted","2026-09-21":"restricted","2026-10-04":"restricted",
  })) {
    assert.equal(scheduledMailGate(new Date(date+"T12:00Z"), [
      {timeZone:"UTC",sunset:new Date(date+"T18:00Z")},
    ]), expected,date);
  }
});

test("evening transitions, DST, opposite sides of the date line and unknown inputs", () => {
  const location = (timeZone, sunset) => ({ timeZone, sunset:new Date(sunset) });
  const ny = location("America/New_York","2026-03-01T22:48Z");
  assert.equal(scheduledMailGate(new Date("2026-03-01T22:47Z"),[ny]),"allowed");
  assert.equal(scheduledMailGate(new Date("2026-03-01T22:49Z"),[ny]),"restricted");
  const now = new Date("2026-03-08T12:00Z");
  assert.equal(scheduledMailGate(now,[location("America/New_York","2026-03-08T22:56Z")]),"allowed");
  const west = location("Pacific/Honolulu","2026-12-04T04:00Z");
  const east = location("Pacific/Kiritimati","2026-12-04T04:30Z");
  const thursday = new Date("2026-12-03T14:00Z");
  assert.equal(scheduledMailGate(thursday,[west]),"allowed");
  assert.equal(scheduledMailGate(thursday,[west,east]),"restricted");
  for (const locations of [null,[],[location("Invalid/Zone",now)],[location("UTC","invalid")],
    [location("UTC","2026-03-07T18:00Z")]]) assert.equal(scheduledMailGate(now,locations),"unknown");
  assert.equal(digestCalendarGate(null),"unknown");
});

test("global dispatch gate covers extreme offsets and validates incoming dates", () => {

  for (const [instant,result] of [
    ["2026-12-06T09:59Z","restricted"], // Saturday in UTC-12
    ["2026-12-06T15:00Z","allowed"],    // Chanukah alone
    ["2026-12-10T10:00Z","restricted"], // Friday in UTC+14
    ["2029-09-20T15:00Z","restricted"],
    ["2026-01-01T11:59Z","unknown"],["2035-12-30T10:00Z","unknown"],["2036-01-01T15:00Z","unknown"],["invalid","unknown"],
  ]) assert.equal(digestCalendarGate(new Date(instant)),result);
  assert.equal(digestCalendarGate(new Date("2026-12-06T15:00Z")),"allowed");
});
