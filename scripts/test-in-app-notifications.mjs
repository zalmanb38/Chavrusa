// Tests for the derived in-app notifications (src/lib/in-app-notifications.ts).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { IntlMessageFormat } from "intl-messageformat";

function load(path, deps = {}) {
  const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, { exports, require: (n) => deps[n], Intl, Date, Map, Set, Promise, JSON, Number, Math, Array, Object, RegExp });
  return exports;
}
const seder = load("lib/recurring-seder.ts");
const lib = load("lib/in-app-notifications.ts", { "@/lib/recurring-seder": seder });

const ME = "me", OTHER = "o1", OTHER2 = "o2", STRANGER_A = "sa", STRANGER_B = "sb";
const NOW = Date.parse("2026-12-22T12:00:00Z");

/** Scripted client: rows are already in the shape PostgREST returns after embedding. Calls are recorded. */
function client(tables, { fail = {} } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      const rec = { table, filters: [] };
      calls.push(rec);
      const q = {};
      for (const m of ["select", "eq", "neq", "gte", "lte", "is", "in", "order", "limit", "or"]) {
        q[m] = (...a) => { rec.filters.push([m, ...a]); return q; };
      }
      q.then = (res) => {
        if (fail[table]) return res({ data: null, error: fail[table] });
        return res({ data: tables[table] ?? [], error: null });
      };
      return q;
    },
  };
}
const person = (id, name) => ({ id, name });
const conn = (id, requester, recipient, unread = 0, status) => ({
  id, requester_id: requester[0], recipient_id: recipient[0],
  requester: person(...requester), recipient: person(...recipient),
  messages: [{ count: unread }], ...(status ? { status } : {}),
});
const ME_ = [ME, "Me"], DOVID = [OTHER, "Dovid"], MOSHE = [OTHER2, "Moshe"];
const base = () => ({
  connect_requests: undefined, // set per query below via the two shapes
});
/** connect_requests serves two queries (connections, pending); tell them apart by their filters. */
function tablesFor({ conns = [], pending = [], proposed = [], confirmed = [], series = [], exceptions = [], suggested = [], blocks = [] }) {
  return { _conns: conns, _pending: pending, _proposed: proposed, _confirmed: confirmed, _series: series, _exceptions: exceptions, _suggested: suggested, _blocks: blocks };
}
function make(spec, opts) {
  const t = tablesFor(spec);
  const c = client({}, opts);
  const origFrom = c.from;
  c.from = (table) => {
    const q = origFrom(table);
    const rec = c.calls.at(-1);
    q.then = (res) => {
      const failure = opts?.fail?.[table + (rec.__kind ?? "")];
      let key = table;
      if (table === "connect_requests") key = rec.filters.some((f) => f[0] === "eq" && f[1] === "recipient_id") ? "_pending" : "_conns";
      if (table === "study_sessions") key = rec.filters.some((f) => f[0] === "eq" && f[2] === "confirmed") ? "_confirmed" : "_proposed";
      if (table === "recurring_sedarim") key = "_series";
      if (table === "recurring_seder_exceptions") key = "_exceptions";
      if (table === "recurring_seder_suggestions") key = "_suggested";
      if (table === "blocks") key = "_blocks";
      const fail = opts?.fail?.[key];
      if (fail) return res({ data: null, error: fail });
      return res({ data: t[key] ?? [], error: null });
    };
    return q;
  };
  return c;
}
const session = (id, connection, by, at, status = "proposed", updated_at) => ({
  id, connect_request_id: connection.id, proposed_by: by, scheduled_at: at, status, updated_at, connection,
});

test("count and page come from ONE rule: they always agree", async () => {
  const c1 = conn("c1", ME_, DOVID, 2), c2 = conn("c2", MOSHE, ME_, 1), c3 = conn("c3", ME_, DOVID, 0);
  const spec = {
    conns: [c1, c2, c3],
    pending: [{ id: "p1", created_at: "2026-12-20T00:00:00Z", requester_id: STRANGER_A, requester: person(STRANGER_A, "Blocked Person") },
              { id: "p2", created_at: "2026-12-20T00:00:00Z", requester_id: "r2", requester: person("r2", "Rivka") }],
    proposed: [session("s1", c1, OTHER, "2026-12-23T15:00:00Z", "proposed", "2026-12-22T11:00:00Z")],
    blocks: [{ blocked_id: STRANGER_A }],
  };
  const n = await lib.loadNeedsCount(make(spec), ME, NOW);
  const p = await lib.loadNotifications(make(spec), ME, NOW);
  assert.equal(p.status, "ok");
  // Rivka (request) + 2 threads + 1 proposal; the blocked requester is out of BOTH.
  assert.equal(n.count, 4);
  assert.equal(p.needs.length, n.count);
  assert.equal(n.unreadMessages, 3, "the Requests badge is the exact message total");
  assert.equal(p.needs.find((x) => x.kind === "message" && x.requestId === "c1").count, 2);
});

test("hidden people never count: a connection whose other profile is not visible is not an item", async () => {
  // PostgREST drops the row (inner join) when the other profile is hidden; a null embed must also be ignored.
  const hidden = { ...conn("c9", ME_, DOVID, 5), recipient: null };
  const n = await lib.loadNeedsCount(make({ conns: [hidden] }), ME, NOW);
  assert.equal(n.count, 0);
  assert.equal(n.unreadMessages, 0);
});

test("a connection the viewer does not belong to (what an admin could otherwise read) is ignored", async () => {
  const foreign = conn("cx", [STRANGER_A, "Dov"], [STRANGER_B, "Ezra"], 2);
  const proposed = [session("sx", foreign, STRANGER_A, "2026-12-23T15:00:00Z")];
  const n = await lib.loadNeedsCount(make({ conns: [foreign], proposed }), ME, NOW);
  assert.equal(n.count, 0);
  assert.equal(n.unreadMessages, 0);
  const p = await lib.loadNotifications(make({ conns: [foreign], proposed, confirmed: [session("cx2", foreign, STRANGER_A, "2026-12-24T15:00:00Z", "confirmed")] }), ME, NOW);
  assert.equal(p.needs.length, 0);
  assert.equal(p.upcoming.length, 0);
});

test("every read is scoped to the viewer's own connections in the query itself", async () => {
  const c = make({});
  await lib.loadNotifications(c, ME, NOW);
  const by = (t) => c.calls.filter((x) => x.table === t);
  const scoped = (rec, referenced) => rec.filters.some((f) => f[0] === "or" && String(f[1]).includes(`requester_id.eq.${ME}`) && String(f[1]).includes(`recipient_id.eq.${ME}`) && (!referenced || f[2]?.referencedTable === "connection"));
  assert.ok(by("connect_requests").some((r) => scoped(r)), "connections");
  assert.ok(by("connect_requests").some((r) => r.filters.some((f) => f[1] === "recipient_id" && f[2] === ME)), "pending requests are addressed to me");
  for (const t of ["study_sessions", "recurring_sedarim"]) for (const r of by(t)) assert.ok(scoped(r, true), t);
  assert.ok(by("study_sessions").every((r) => r.filters.some((f) => f[1] === "connection.status" && f[2] === "accepted")));
});

test("each number fails on its own: a failed sessions read no longer blanks the Requests badge", async () => {
  const c1 = conn("c1", ME_, DOVID, 3);
  const n = await lib.loadNeedsCount(make({ conns: [c1] }, { fail: { _proposed: { code: "XX000" } } }), ME, NOW);
  assert.equal(n.count, null);
  assert.equal(n.unreadMessages, 3);
  const m = await lib.loadNeedsCount(make({}, { fail: { _conns: { code: "XX000" } } }), ME, NOW);
  assert.equal(m.count, null);
  assert.equal(m.unreadMessages, null);
  assert.equal((await lib.loadNotifications(make({}, { fail: { _blocks: { code: "XX000" } } }), ME, NOW)).status, "unavailable");
});

test("proposals: only from the other member and in the future (query)", async () => {
  const c = make({});
  await lib.loadNeedsCount(c, ME, NOW);
  const s = c.calls.find((x) => x.table === "study_sessions").filters;
  assert.ok(s.some((f) => f[0] === "eq" && f[1] === "status" && f[2] === "proposed"));
  assert.ok(s.some((f) => f[0] === "neq" && f[1] === "proposed_by" && f[2] === ME));
  assert.ok(s.some((f) => f[0] === "gte" && f[1] === "scheduled_at"));
});

test("only the exact 'table missing' codes mean no recurring series", async () => {
  assert.equal((await lib.loadNotifications(make({}, { fail: { _series: { code: "42P01", message: "x" } } }), ME, NOW)).status, "ok");
  assert.equal((await lib.loadNotifications(make({}, { fail: { _series: { code: "PGRST205" } } }), ME, NOW)).status, "ok");
  // Words that used to be matched are no longer enough.
  assert.equal((await lib.loadNotifications(make({}, { fail: { _series: { message: "column does not exist" } } }), ME, NOW)).status, "unavailable");
  assert.equal((await lib.loadNotifications(make({}, { fail: { _series: { code: "42703", message: "relation" } } }), ME, NOW)).status, "unavailable");
});

test("upcoming: recurring honours skips; a seder moved up to four days forward stays visible on every day until it starts", async () => {
  const cn = conn("c2", MOSHE, ME_, 0);
  // Monday 20:00 New York.
  const series = [{ id: "ser1", connect_request_id: "c2", zone: "America/New_York", weekday: 1, start_local: "20:00:00", minutes: 60, starts_on: "2026-12-01", paused_until: null, connection: cn }];
  // Monday 2026-12-21 moved to Thursday 2026-12-24 20:00 New York (= 2026-12-25T01:00Z).
  const exceptions = [{ series_id: "ser1", local_date: "2026-12-21", kind: "move", moved_start_at: "2026-12-25T01:00:00Z" }];
  for (const day of ["2026-12-21T15:00:00Z", "2026-12-22T15:00:00Z", "2026-12-23T15:00:00Z", "2026-12-24T15:00:00Z"]) {
    const r = await lib.loadNotifications(make({ conns: [cn], series, exceptions }), ME, Date.parse(day));
    assert.ok(r.upcoming.some((u) => u.at === "2026-12-25T01:00:00.000Z"), `visible on ${day}`);
  }
  // Skipped week: gone.
  const skip = [{ series_id: "ser1", local_date: "2026-12-21", kind: "skip", moved_start_at: null }];
  const r = await lib.loadNotifications(make({ conns: [cn], series, exceptions: skip }), ME, Date.parse("2026-12-22T15:00:00Z"));
  assert.ok(!r.upcoming.some((u) => u.at === "2026-12-22T01:00:00.000Z"));
});

test("a one-off at the same instant as a series occurrence is one entry; blocked people are not listed", async () => {
  const cn = conn("c2", MOSHE, ME_, 0);
  const series = [{ id: "ser1", connect_request_id: "c2", zone: "America/New_York", weekday: 2, start_local: "20:00:00", minutes: 60, starts_on: "2026-12-01", paused_until: null, connection: cn }];
  const confirmed = [session("u2", cn, ME, "2026-12-23T01:00:00Z", "confirmed")];
  let r = await lib.loadNotifications(make({ conns: [cn], series, confirmed }), ME, NOW);
  assert.equal(r.upcoming.filter((u) => u.requestId === "c2").length, 1);
  r = await lib.loadNotifications(make({ conns: [cn], series, confirmed, blocks: [{ blocked_id: OTHER2 }] }), ME, NOW);
  assert.equal(r.upcoming.length, 0);
});

test("a session in progress stays listed (one-off for an hour, series until its end)", async () => {
  const cn = conn("c2", MOSHE, ME_, 0);
  const started = [session("u3", cn, ME, "2026-12-22T11:30:00Z", "confirmed")]; // began 30 min before NOW
  const r = await lib.loadNotifications(make({ conns: [cn], confirmed: started }), ME, NOW);
  assert.equal(r.upcoming.length, 1);
  // Series occurrence Tue 2026-12-22 06:30 New York = 11:30Z, 60 minutes: still running at 12:00Z, over at 12:31Z.
  const series = [{ id: "s9", connect_request_id: "c2", zone: "America/New_York", weekday: 2, start_local: "06:30:00", minutes: 60, starts_on: "2026-12-01", paused_until: null, connection: cn }];
  assert.equal((await lib.loadNotifications(make({ conns: [cn], series }), ME, NOW)).upcoming.some((u) => u.at === "2026-12-22T11:30:00.000Z"), true);
  assert.equal((await lib.loadNotifications(make({ conns: [cn], series }), ME, Date.parse("2026-12-22T12:31:00Z"))).upcoming.some((u) => u.at === "2026-12-22T11:30:00.000Z"), false);
});

test("links go to the request list, the conversation, and the sessions", () => {
  assert.equal(lib.notificationHref({ kind: "request", requestId: "x" }), "/requests#request-x");
  assert.equal(lib.notificationHref({ kind: "message", requestId: "x" }), "/matches/x#messages");
  assert.equal(lib.notificationHref({ kind: "session", requestId: "x" }), "/matches/x#sessions");
});

test("ICU plurals format in every locale, Hebrew one/two/other", () => {
  for (const l of ["en", "he", "fr", "es"]) {
    const m = JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8")).InAppNotifications;
    for (const key of ["messageRow", "bellWithCount"]) for (const count of [0, 1, 2, 5, 11]) {
      const out = new IntlMessageFormat(m[key], l).format({ count, name: "X" });
      assert.ok(typeof out === "string" && out.length > 0 && !out.includes("{"), `${l}.${key} ${count}`);
    }
  }
  const he = JSON.parse(readFileSync(new URL("../messages/he.json", import.meta.url), "utf8")).InAppNotifications;
  assert.match(new IntlMessageFormat(he.messageRow, "he").format({ count: 2, name: "X" }), /שתי הודעות/);
  assert.match(new IntlMessageFormat(he.messageRow, "he").format({ count: 1, name: "X" }), /אחת/);
});

test("needs: a weekly-seder time waiting for the viewer counts; one that has passed, or from someone blocked, does not", async () => {
  const connection = conn("c1", ME_, DOVID);
  const row = (id, over = {}) => ({ id, connect_request_id: "c1", moved_start_at: null, created_at: "2026-12-22T11:00:00Z", connection, ...over });
  const suggested = [row("w1"), row("w2", { moved_start_at: "2026-12-24T20:00:00Z" }), row("w3", { moved_start_at: "2026-12-22T11:00:00Z" })];
  const c = make({ suggested });
  const out = await lib.loadNotifications(c, ME, NOW);
  assert.deepEqual([...out.needs].map((n) => [n.kind, n.key, n.at]), [["session", "w:w1", undefined], ["session", "w:w2", "2026-12-24T20:00:00Z"]]);
  assert.equal((await lib.loadNeedsCount(make({ suggested }), ME, NOW)).count, 2);
  const q = c.calls.find((x) => x.table === "recurring_seder_suggestions").filters;
  assert.ok(q.some((f) => f[0] === "neq" && f[1] === "suggested_by" && f[2] === ME), "never the viewer's own");
  assert.ok(q.some((f) => f[0] === "or" && f[1].includes(ME) && f[2]?.referencedTable === "connection"), "only the viewer's own connections");
  assert.equal((await lib.loadNeedsCount(make({ suggested, blocks: [{ blocked_id: OTHER }] }), ME, NOW)).count, 0);
});

test("needs: before migration 0079 the missing table means nothing to answer; any other failure is unavailable", async () => {
  for (const code of ["PGRST205", "PGRST200", "42P01"]) assert.equal((await lib.loadNeedsCount(make({}, { fail: { _suggested: { code } } }), ME, NOW)).count, 0, code);
  assert.equal((await lib.loadNeedsCount(make({}, { fail: { _suggested: { code: "500" } } }), ME, NOW)).count, null);
});
