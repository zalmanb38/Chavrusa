import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { runInNewContext } from "node:vm";
const load = (p) => {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(p, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, Intl, Date, Number, Set });
  return exports;
};
const { planReminder } = load("../src/lib/session-reminders.ts");
const { memberDayGate } = load("../src/lib/scheduled-mail-calendar.ts");

// Tuesday 2026-12-22. Session Wednesday 23 Dec 20:00 New York = 01:00Z 24 Dec.
const start = new Date("2026-12-24T01:00:00Z");
const base = (over = {}) => ({
  now: new Date("2026-12-23T01:10:00Z"), startsAt: start, confirmed: true, optedIn: true,
  zone: "America/New_York", channel: "email", activityEmails: true, smsAllowed: false,
  handled: new Set(), keyPrefix: "u1:occ1", smsSentToday: 0, calendarGate: memberDayGate, ...over,
});

test("opt-in is required and nothing is assumed", () => {
  assert.equal(planReminder(base({ optedIn: false }), "24h").skip, "not_opted_in");
  assert.equal(planReminder(base({ zone: null }), "24h").skip, "no_zone");
});
test("a due 24h reminder goes by email once, never twice", () => {
  const d = planReminder(base(), "24h");
  assert.deepEqual([...d.send], ["email"]);
  assert.equal(planReminder(base({ handled: new Set([d.key]) }), "24h").skip, "already_handled");
});
test("never sent late or early", () => {
  assert.equal(planReminder(base({ now: new Date("2026-12-23T12:00:00Z") }), "24h").skip, "too_late");
  assert.equal(planReminder(base({ now: new Date("2026-12-22T20:00:00Z") }), "24h").skip, "not_due");
});
test("unsubscribed email member gets no email", () => {
  assert.equal(planReminder(base({ activityEmails: false }), "24h").skip, "no_channel");
});
test("texts: quiet hours, cap, and consent", () => {
  // 20:00 New York is not quiet; 1h reminder at 19:00 local.
  const sms = { channel: "sms", smsAllowed: true, now: new Date("2026-12-24T00:10:00Z") };
  assert.deepEqual([...planReminder(base(sms), "1h").send], ["sms"]);
  assert.equal(planReminder(base({ ...sms, smsSentToday: 6 }), "1h").skip, "daily_cap");
  const night = new Date("2026-12-23T04:00:00Z"); // 23:00 local
  const late = base({ channel: "sms", smsAllowed: true, now: night, startsAt: new Date("2026-12-23T05:00:00Z") });
  assert.equal(planReminder(late, "1h").skip, "quiet_hours");
  assert.equal(planReminder(base({ channel: "sms", smsAllowed: false }), "24h").skip, "no_channel");
});
test("nothing on Shabbos", () => {
  // Saturday 2026-12-26, session Saturday 21:00Z, 1h reminder at 20:00Z (15:00 NY).
  const s = new Date("2026-12-26T21:00:00Z");
  const d = planReminder(base({ startsAt: s, now: new Date("2026-12-26T20:05:00Z") }), "1h");
  assert.equal(d.skip, "calendar_restricted");
});
test("unconfirmed sessions never remind", () => {
  assert.equal(planReminder(base({ confirmed: false }), "24h").skip, "not_confirmed");
});

const { planNudge } = load("../src/lib/session-reminders.ts");
const nf = (over = {}) => ({
  kind: "first", now: new Date("2026-12-23T15:00:00Z"), connectedAt: new Date("2026-12-14T10:00:00Z"),
  lastActivityAt: null, bothActive: true, optedIn: true, activityEmails: true,
  zone: "America/New_York", handled: new Set(), connectionId: "c1", calendarGate: memberDayGate, ...over,
});
test("first-seder nudge: once, only when silent for a week, email only", () => {
  const d = planNudge(nf());
  assert.deepEqual([...d.send], ["email"]);
  assert.equal(planNudge(nf({ handled: new Set([d.key]) })).skip, "already_sent");
  assert.equal(planNudge(nf({ connectedAt: new Date("2026-12-20T10:00:00Z") })).skip, "too_soon");
  assert.equal(planNudge(nf({ lastActivityAt: new Date("2026-12-15T10:00:00Z") })).skip, "has_activity");
});
test("quiet nudge needs 21 days of silence and respects every consent", () => {
  const q = { kind: "quiet", lastActivityAt: new Date("2026-11-20T10:00:00Z") };
  assert.deepEqual([...planNudge(nf(q)).send], ["email"]);
  assert.equal(planNudge(nf({ ...q, lastActivityAt: new Date("2026-12-10T10:00:00Z") })).skip, "has_activity");
  assert.equal(planNudge(nf({ ...q, optedIn: false })).skip, "not_opted_in");
  assert.equal(planNudge(nf({ ...q, activityEmails: false })).skip, "no_email_consent");
  assert.equal(planNudge(nf({ ...q, bothActive: false })).skip, "pair_inactive");
});
test("a nudge never carries an action: it cannot pause or end anything", () => {
  const d = planNudge(nf());
  assert.deepEqual(Object.keys(d).sort(), ["key", "send", "skip"]);
});
test("nudges wait out Shabbos", () => {
  assert.equal(planNudge(nf({ now: new Date("2026-12-26T15:00:00Z") })).skip, "calendar_restricted");
});
