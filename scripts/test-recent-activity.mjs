// Tests for Recent activity (src/lib/recent-activity.ts): fail-closed states and own-rows-only reads.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { IntlMessageFormat } from "intl-messageformat";

const source = readFileSync(new URL("../src/lib/recent-activity.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const mod = {};
runInNewContext(outputText, { exports: mod, require: () => ({}), Date, Array, Number, console });

function client(result) {
  const rec = { filters: [], table: null };
  const q = {};
  for (const m of ["select", "eq", "gte", "order", "limit"]) q[m] = (...a) => { rec.filters.push([m, ...a]); return q; };
  q.then = (res) => res(result);
  return { rec, from(t) { rec.table = t; return q; } };
}
const NOW = Date.parse("2026-12-22T12:00:00Z");
const row = (o) => ({ id: "e1", kind: "session_cancelled", connection_id: "c1", detail_at: "2026-12-30T15:00:00Z", detail_date: null,
  occurred_at: "2026-12-22T10:00:00Z", read_at: null, connection: { requester: { id: "me", name: "Me" }, recipient: { id: "o1", name: "Dov" } }, ...o });

test("reads only the viewer's own rows, last 14 days, newest first, capped at 200", async () => {
  const c = client({ data: [row({})], error: null });
  const r = await mod.loadRecentActivity(c, "me", NOW);
  assert.equal(c.rec.table, "notification_events");
  assert.deepEqual(c.rec.filters.find((f) => f[0] === "eq"), ["eq", "user_id", "me"]);
  assert.equal(c.rec.filters.find((f) => f[0] === "gte")[2], "2026-12-08T12:00:00.000Z");
  assert.deepEqual(c.rec.filters.find((f) => f[0] === "limit"), ["limit", 200]);
  assert.equal(r.status, "ok");
  assert.deepEqual({ ...r.items[0] }, { id: "e1", kind: "session_cancelled", connectionId: "c1", name: "Dov", detailAt: "2026-12-30T15:00:00Z", detailDate: null, occurredAt: "2026-12-22T10:00:00Z", unread: true });
});

test("the other member is whichever side is not the viewer, in either direction", async () => {
  const c = client({ data: [row({ connection: { requester: { id: "o1", name: "Dov" }, recipient: { id: "me", name: "Me" } } })], error: null });
  assert.equal((await mod.loadRecentActivity(c, "me", NOW)).items[0].name, "Dov");
});

test("rows whose members are hidden, or that do not include the viewer, are dropped", async () => {
  const c = client({ data: [row({ id: "a", connection: null }), row({ id: "b", connection: { requester: null, recipient: { id: "o1", name: "Dov" } } }),
    row({ id: "c", connection: { requester: { id: "x", name: "X" }, recipient: { id: "y", name: "Y" } } }), row({ id: "d", read_at: "2026-12-22T11:00:00Z" })], error: null });
  const r = await mod.loadRecentActivity(c, "me", NOW);
  assert.equal(JSON.stringify(r.items.map((i) => [i.id, i.unread])), JSON.stringify([["d", false]]));
});

test("fails closed: missing table hides the section; any other error is 'unavailable', never an empty list", async () => {
  for (const code of ["42P01", "PGRST205"]) assert.equal((await mod.loadRecentActivity(client({ data: null, error: { code } }), "me", NOW)).status, "off");
  assert.equal((await mod.loadRecentActivity(client({ data: null, error: { code: "500" } }), "me", NOW)).status, "unavailable");
});

test("event wording: every kind has text in all four locales with a name, and timed kinds have a time slot", () => {
  const kinds = ["request_accepted","session_confirmed","session_rescheduled","session_cancelled","series_saved","series_changed","series_paused","series_resumed","series_ended","series_skipped","series_moved","series_week_restored"];
  const needWhen = new Set(["session_confirmed","session_rescheduled","session_cancelled","series_skipped","series_moved","series_week_restored"]);
  for (const loc of ["en", "he", "fr", "es"]) {
    const m = JSON.parse(readFileSync(new URL(`../messages/${loc}.json`, import.meta.url), "utf8")).InAppNotifications;
    for (const k of kinds) {
      const msg = m["a_" + k];
      assert.ok(msg, `${loc} a_${k}`);
      assert.ok(msg.includes("{name}"), `${loc} a_${k} name`);
      assert.equal(msg.includes("{when}"), needWhen.has(k), `${loc} a_${k} when`);
      assert.equal(new IntlMessageFormat(msg, loc).format({ name: "N", when: "W" }).includes("W"), needWhen.has(k));
    }
    for (const k of ["recentTitle", "recentEmpty", "recentUnavailable", "markAll"]) assert.ok(m[k], `${loc} ${k}`);
  }
});

test("Mark all sends only displayed unread ids, at most 200, as hidden fields; the action filters and caps again", () => {
  const page = readFileSync(new URL("../src/app/[locale]/(member)/notifications/page.tsx", import.meta.url), "utf8");
  const action = readFileSync(new URL("../src/app/[locale]/(member)/notifications/actions.ts", import.meta.url), "utf8");
  assert.match(page, /filter\(\(i\) => i\.unread\)\.slice\(0, MAX_ACTIVITY\)/);
  assert.match(action, /slice\(0, 200\)/);
  assert.match(action, /mark_notification_events_read/);
});
