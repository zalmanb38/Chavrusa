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

const ME = "me", OTHER = "o1", OTHER2 = "o2";
const NOW = Date.parse("2026-12-22T12:00:00Z");

/** Scripted client: each table returns its rows; calls are recorded. */
function client(tables, { fail = [] } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      const rec = { table, filters: [] };
      calls.push(rec);
      const q = {};
      for (const m of ["select", "eq", "neq", "gte", "lte", "is", "in", "order", "limit"]) {
        q[m] = (...a) => { rec.filters.push([m, ...a]); return q; };
      }
      q.then = (res) => {
        if (fail.includes(table)) return res({ data: null, count: null, error: { message: "boom" } });
        // Equality, inequality and IN filters are applied like the database would.
        const rows = (tables[table] ?? []).filter((row) => rec.filters.every(([m, col, val]) => {
          if (!(col in row)) return true;
          if (m === "eq") return row[col] === val;
          if (m === "neq") return row[col] !== val;
          if (m === "in") return val.includes(row[col]);
          return true;
        }));
        return res({ data: rows, count: rows.length, error: null });
      };
      return q;
    },
  };
}

test("count: unread THREADS not messages; keeps message total for the Requests badge", async () => {
  const c = client({
    connect_requests: [{ id: "r1" }],
    messages: [{ connect_request_id: "c1" }, { connect_request_id: "c1" }, { connect_request_id: "c2" }],
    study_sessions: [{ id: "s1" }],
  });
  const r = await lib.loadNeedsCount(c, ME, NOW);
  assert.equal(r.status, "ok");
  assert.equal(r.count, 1 + 2 + 1);
  assert.equal(r.unreadMessages, 3);
});

test("count: only proposals from the OTHER member, in the future, on accepted connections", async () => {
  const c = client({});
  await lib.loadNeedsCount(c, ME, NOW);
  const s = c.calls.find((x) => x.table === "study_sessions").filters;
  assert.ok(s.some((f) => f[0] === "eq" && f[1] === "status" && f[2] === "proposed"));
  assert.ok(s.some((f) => f[0] === "neq" && f[1] === "proposed_by" && f[2] === ME));
  assert.ok(s.some((f) => f[0] === "gte" && f[1] === "scheduled_at"));
  assert.ok(s.some((f) => f[0] === "eq" && f[1] === "connect_request.status" && f[2] === "accepted"));
  const r = c.calls.find((x) => x.table === "connect_requests").filters;
  assert.ok(r.some((f) => f[1] === "recipient_id" && f[2] === ME), "outgoing requests are never counted");
  assert.ok(r.some((f) => f[1] === "status" && f[2] === "pending"));
});

test("a failed read is unavailable, never a zero", async () => {
  for (const t of ["connect_requests", "messages", "study_sessions"]) {
    assert.equal((await lib.loadNeedsCount(client({}, { fail: [t] }), ME, NOW)).status, "unavailable");
  }
  assert.equal((await lib.loadNotifications(client({}, { fail: ["messages"] }), ME, NOW)).status, "unavailable");
  assert.equal((await lib.loadNotifications(client(base(), { fail: ["profiles"] }), ME, NOW)).status, "unavailable");
});

const base = () => ({
  connect_requests: [
    // the same table serves pending requests and the accepted-connection lookup
    { id: "c1", requester_id: ME, recipient_id: OTHER, status: "accepted", created_at: "2026-12-01T00:00:00Z" },
    { id: "c2", requester_id: OTHER2, recipient_id: ME, status: "accepted", created_at: "2026-12-01T00:00:00Z" },
    { id: "p1", requester_id: OTHER, recipient_id: ME, status: "pending", created_at: "2026-12-20T00:00:00Z" },
  ],
  profiles: [{ id: OTHER, name: "Dovid" }, { id: OTHER2, name: "Moshe" }],
  messages: [{ connect_request_id: "c1" }, { connect_request_id: "c1" }, { connect_request_id: "c2" }],
  study_sessions: [
    { id: "s1", connect_request_id: "c1", scheduled_at: "2026-12-23T15:00:00Z", proposed_by: OTHER, status: "proposed" },
  ],
});

test("page lists: request, one row per unread thread with its count, proposed session", async () => {
  const r = await lib.loadNotifications(client(base()), ME, NOW);
  assert.equal(r.status, "ok");
  const kinds = r.needs.map((n) => n.kind).sort();
  assert.ok(kinds.includes("request") && kinds.includes("session"));
  const msgs = r.needs.filter((n) => n.kind === "message");
  assert.equal(msgs.length, 2);
  assert.equal(msgs.find((m) => m.requestId === "c1").count, 2);
});

test("someone the viewer cannot see (blocked either way) produces no row", async () => {
  const t = base();
  t.profiles = [{ id: OTHER2, name: "Moshe" }];
  const r = await lib.loadNotifications(client(t), ME, NOW);
  assert.deepEqual([...r.needs.map((n) => n.name)], ["Moshe"]);
});

test("a connection that is no longer accepted yields no message or session row", async () => {
  const t = base();
  t.connect_requests = t.connect_requests.filter((x) => x.status === "pending");
  const r = await lib.loadNotifications(client(t), ME, NOW);
  assert.deepEqual([...r.needs.map((n) => n.kind)], ["request"]);
});

test("upcoming: confirmed within a week; recurring honours skips and moves; no duplicates", async () => {
  const t = base();
  t.study_sessions = [
    { id: "u1", connect_request_id: "c1", scheduled_at: "2026-12-24T15:00:00Z", proposed_by: ME, status: "confirmed" },
  ];
  // Tuesday 2026-12-22 20:00 New York is 2026-12-23T01:00Z; weekly.
  t.recurring_sedarim = [{ id: "ser1", connect_request_id: "c2", zone: "America/New_York", weekday: 2, start_local: "20:00:00", minutes: 60, starts_on: "2026-12-01", paused_until: null }];
  let r = await lib.loadNotifications(client(t), ME, NOW);
  assert.ok(r.upcoming.some((u) => u.key.startsWith("u:")));
  assert.ok(r.upcoming.some((u) => u.key.startsWith("x:ser1") && u.at === "2026-12-23T01:00:00.000Z"));
  // skip that week: gone; next week is outside the 7-day window
  t.recurring_seder_exceptions = [{ series_id: "ser1", local_date: "2026-12-22", kind: "skip", moved_start_at: null }];
  r = await lib.loadNotifications(client(t), ME, NOW);
  assert.ok(!r.upcoming.some((u) => u.key.startsWith("x:")));
  // move it: shows at the new time
  t.recurring_seder_exceptions = [{ series_id: "ser1", local_date: "2026-12-22", kind: "move", moved_start_at: "2026-12-25T18:00:00Z" }];
  r = await lib.loadNotifications(client(t), ME, NOW);
  assert.ok(r.upcoming.some((u) => u.at === "2026-12-25T18:00:00.000Z"));
  // a one-off at the same instant as an occurrence is one entry
  t.recurring_seder_exceptions = [];
  t.study_sessions = [{ id: "u2", connect_request_id: "c2", scheduled_at: "2026-12-23T01:00:00Z", proposed_by: ME, status: "confirmed" }];
  r = await lib.loadNotifications(client(t), ME, NOW);
  assert.equal(r.upcoming.filter((u) => u.requestId === "c2").length, 1);
});

test("a missing recurring table is 'no series', not an outage", async () => {
  const c = client(base());
  const orig = c.from;
  c.from = (t) => {
    const q = orig(t);
    if (t === "recurring_sedarim") q.then = (res) => res({ data: null, error: { message: 'relation "recurring_sedarim" does not exist' } });
    return q;
  };
  assert.equal((await lib.loadNotifications(c, ME, NOW)).status, "ok");
});

test("links go to the request list, the conversation, and the sessions", () => {
  assert.equal(lib.notificationHref({ kind: "request", requestId: "x" }), "/requests#requests-incoming");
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
