// Run with node --test scripts/test-native-helpers.mjs. Pure logic, no network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const load = async (p) => {
  const js = ts.transpileModule(readFileSync(new URL(p, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
};
const { pathFromLink } = await load("../src/lib/native/deep-links.ts");
const { buildIcs, buildIcsCalendar, fold, escapeText } = await load("../src/lib/calendar/ics.ts");

test("deep links: own https host and known sections only", () => {
  assert.equal(pathFromLink("https://chavrusalink.com/he/requests"), "/he/requests");
  assert.equal(pathFromLink("https://www.chavrusalink.com/matches/abc?x=1"), "/matches/abc?x=1");
  assert.equal(pathFromLink("/yi/my-learning"), "/yi/my-learning");
  assert.equal(pathFromLink("https://chavrusalink.com/"), "/");
});
test("deep links: everything else is refused", () => {
  for (const bad of [
    "http://chavrusalink.com/en/requests", "https://evil.example/en/requests", "https://chavrusalink.com.evil.example/",
    "https://chavrusalink.com@evil.example/", "//evil.example/en/requests", "javascript:alert(1)",
    "https://chavrusalink.com/en/admin", "https://chavrusalink.com/auth/callback?code=1", "https://chavrusalink.com/en/reset-password",
    "https://chavrusalink.com/en/../admin", "not a url",
  ]) assert.equal(pathFromLink(bad), null, bad);
});
test("ics: valid shape, escaping, UTC times, default one hour", () => {
  const s = buildIcs({ uid: "abc-123", title: "Gemara; Bava, Metzia", startsAt: new Date("2026-12-24T18:00:00Z"), description: "Line1\nLine2" }, new Date("2026-12-23T00:00:00Z"));
  assert.match(s, /^BEGIN:VCALENDAR\r\n/);
  assert.match(s, /DTSTART:20261224T180000Z\r\n/);
  assert.match(s, /DTEND:20261224T190000Z\r\n/);
  assert.match(s, /SUMMARY:Gemara\\; Bava\\, Metzia\r\n/);
  assert.match(s, /DESCRIPTION:Line1\\nLine2\r\n/);
  assert.match(s, /UID:abc-123@chavrusalink.com/);
  assert.ok(s.endsWith("END:VCALENDAR\r\n"));
});
test("ics: rejects end before start, folds long Hebrew lines within 75 bytes", () => {
  assert.throws(() => buildIcs({ uid: "x", title: "t", startsAt: new Date("2026-12-24T18:00:00Z"), endsAt: new Date("2026-12-24T17:00:00Z") }));
  const f = fold("SUMMARY:" + "שלום".repeat(40));
  for (const line of f.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75);
  assert.equal(f.replace(/\r\n /g, ""), "SUMMARY:" + "שלום".repeat(40));
  assert.equal(escapeText("a\\b"), "a\\\\b");
});

test("buildIcsCalendar: several weekly events, UTC, no private details", () => {
  const now = new Date("2026-12-23T00:00:00Z");
  const s = buildIcsCalendar([
    { uid: "seder-1-2026-12-28", title: "Chavrusa Link", startsAt: new Date("2027-03-07T01:00:00Z"), endsAt: new Date("2027-03-07T02:00:00Z") },
    { uid: "seder-1-2027-03-14", title: "Chavrusa Link", startsAt: new Date("2027-03-14T00:00:00Z"), endsAt: new Date("2027-03-14T01:00:00Z") },
  ], now);
  assert.equal((s.match(/BEGIN:VEVENT/g) ?? []).length, 2);
  assert.equal((s.match(/BEGIN:VCALENDAR/g) ?? []).length, 1);
  assert.match(s, /DTSTART:20270314T000000Z/);
  assert.ok(!/DESCRIPTION|URL:|LOCATION/.test(s));
  assert.throws(() => buildIcsCalendar([]));
});
