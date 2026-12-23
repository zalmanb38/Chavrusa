import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { runInNewContext } from "node:vm";

const cache = {};
function load(name) {
  if (cache[name]) return cache[name];
  const exports = {};
  const src = readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), "utf8");
  const req = (id) => (id.startsWith("@/lib/") ? load(id.slice(6)) : {});
  runInNewContext(ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText,
    { exports, require: req, Intl, Date, Number, Set, Map, Object, Promise, String, Array });
  return (cache[name] = exports);
}
const { runReminderDryRun } = load("session-reminders-dry-run");

// Minimal stand-in for the service-role client: returns canned rows per table.
function fakeAdmin(tables, writes) {
  return {
    from(t) {
      const q = {
        select: () => q, eq: () => q, is: () => q, gte: () => q, lte: () => q, in: () => q, limit: () => q,
        upsert: async (rows) => { writes.push(...rows); return { error: null }; },
        then: (ok) => ok({ data: tables[t] ?? [], error: null }),
      };
      return q;
    },
  };
}
const now = new Date("2026-12-23T01:10:00Z"); // Tue 20:10 New York
const start = "2026-12-24T01:00:00Z";           // Wed 20:00 New York, ~24h away
const base = () => ({
  notification_preferences: [
    { id: "a", channel: "email", activity_emails: true, reminder_time_zone: "America/New_York" },
    { id: "b", channel: "email", activity_emails: false, reminder_time_zone: "America/New_York" },
  ],
  study_sessions: [{ id: "s1", connect_request_id: "c1", scheduled_at: start }],
  recurring_sedarim: [],
  connect_requests: [{ id: "c1", requester_id: "a", recipient_id: "b", status: "accepted" }],
});

test("dry run counts one email, skips the unsubscribed partner, sends nothing", async () => {
  const writes = [];
  const r = await runReminderDryRun(fakeAdmin(base(), writes), now);
  assert.equal(r.wouldSend, 1);
  assert.equal(r.bySkip.no_channel, 1);
  assert.equal(writes.length, 2);
  assert.ok(writes.every((w) => w.mode === "dry_run"));
  assert.deepEqual(Object.keys(r).sort(), ["bySkip", "considered", "recorded", "wouldSend"]);
});
test("nobody opted in means nothing considered", async () => {
  const t = base(); t.notification_preferences = [];
  const r = await runReminderDryRun(fakeAdmin(t, []), now);
  assert.equal(r.considered, 0);
});
test("a non-accepted connection never reminds", async () => {
  const t = base(); t.connect_requests[0].status = "pending";
  assert.equal((await runReminderDryRun(fakeAdmin(t, []), now)).considered, 0);
});
test("a weekly seder occurrence is found", async () => {
  const t = base(); t.study_sessions = [];
  t.recurring_sedarim = [{ id: "r1", connect_request_id: "c1", zone: "America/New_York", weekday: 3,
    start_local: "20:00:00", minutes: 45, starts_on: "2026-12-01", paused_until: null }];
  t.recurring_seder_exceptions = [];
  const r = await runReminderDryRun(fakeAdmin(t, []), now);
  assert.equal(r.wouldSend, 1);
});
