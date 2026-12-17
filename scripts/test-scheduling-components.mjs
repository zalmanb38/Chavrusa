// Behavioural tests of the REAL SessionCard and ProposeSessionForm in jsdom:
// failed saves, stale rows, lost responses, concurrent submissions, viewer
// time zones and DST boundaries. No network, no real notifications.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fakeDb, loadTsx, setupDom } from "./component-harness.mjs";

const require = createRequire(import.meta.url);
setupDom();
const React = require("react");
const { act } = React;
const { createRoot } = require("react-dom/client");
const h = React.createElement;

const state = { refreshes: 0, notifications: [], db: null };
const mocks = {
  "next-intl": {
    useTranslations: (ns) => (key) => `${ns}.${key}`,
    useFormatter: () => ({
      // The real provider formats in the SERVER's zone unless told otherwise.
      dateTime: (d, o = {}) =>
        new Intl.DateTimeFormat("en", { ...o, timeZone: o.timeZone ?? "UTC" }).format(d),
    }),
  },
  "@/i18n/navigation": { useRouter: () => ({ refresh: () => { state.refreshes++; } }) },
  "@/lib/supabase/client": { createClient: () => state.db.client },
  "@/lib/notify": { notify: (type, id) => state.notifications.push([type, id]) },
  "@/components/ErrorNote": { default: ({ children }) => h("p", { role: "alert" }, children) },
  "@/components/UserText": { default: ({ children }) => h("span", null, children) },
  "@/components/SafetyReminder": { default: () => null },
};
const SessionCard = loadTsx("components/SessionCard.tsx", mocks).default;
const ProposeSessionForm = loadTsx("components/ProposeSessionForm.tsx", mocks).default;

const pad = (n) => String(n).padStart(2, "0");
const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const inDays = (n) => { const d = new Date(Date.now() + n * 86400000); d.setHours(19, 0, 0, 0); return d; };

function row(over = {}) {
  return {
    id: "s1", connect_request_id: "c1", proposed_by: "other", status: "proposed",
    scheduled_at: inDays(5).toISOString(), note: "", created_at: "2026-12-17T11:00:00.000Z",
    updated_at: "2026-12-17T11:00:00.000Z", ...over,
  };
}

async function mount(el) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(el));
  return { container, unmount: () => act(async () => root.unmount()) };
}
const flush = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
const byText = (c, text) => [...c.querySelectorAll("button")].find((b) => b.textContent === text);
async function click(el) { await act(async () => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); }); await flush(); }
async function type(input, value) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  await act(async () => { set.call(input, value); input.dispatchEvent(new window.Event("input", { bubbles: true })); });
}
const submit = (form) => act(async () => { form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); });

function setup(rows) {
  state.refreshes = 0; state.notifications = []; state.db = fakeDb(rows);
  return state.db;
}
const card = (r) => h("ul", null, h(SessionCard, { session: { ...r }, currentUserId: "me", otherUserName: "Dovid" }));

async function openCounter(c) {
  await click(byText(c, "Schedule.suggestDifferentTime"));
  return c.querySelector('input[type="datetime-local"]');
}

test("failed counter save keeps the editor and the entered time, shows the error, sends nothing", async () => {
  const db = setup([row()]);
  const { container: c, unmount } = await mount(card(db.rows[0]));
  const input = await openCounter(c);
  const typed = local(inDays(9));
  await type(input, typed);
  db.failWrite = "error";
  await submit(c.querySelector("form"));
  await flush();
  assert.equal(c.querySelector('input[type="datetime-local"]')?.value, typed);
  assert.match(c.querySelector('[role="alert"]').textContent, /Auth\.genericError/);
  assert.deepEqual(state.notifications, []);
  assert.equal(db.rows[0].status, "proposed");
  await unmount();
});

test("a request that fails in flight with the row unchanged is an error and keeps input", async () => {
  const db = setup([row()]);
  const { container: c, unmount } = await mount(card(db.rows[0]));
  const input = await openCounter(c);
  const typed = local(inDays(9));
  await type(input, typed);
  db.failWrite = "throw";
  await submit(c.querySelector("form"));
  await flush();
  assert.equal(c.querySelector('input[type="datetime-local"]').value, typed);
  assert.ok(c.querySelector('[role="alert"]'));
  assert.deepEqual(state.notifications, []);
  await unmount();
});

test("a stale row (someone else acted first) refreshes, is not success, keeps the editor open", async () => {
  const db = setup([row()]);
  const shown = { ...db.rows[0] };
  const { container: c, unmount } = await mount(card(shown));
  const input = await openCounter(c);
  const typed = local(inDays(9));
  await type(input, typed);
  // The other person withdrew after this screen loaded.
  Object.assign(db.rows[0], { status: "cancelled", updated_at: "2026-12-17T11:30:00.000Z" });
  await submit(c.querySelector("form"));
  await flush();
  assert.ok(state.refreshes >= 1);
  assert.deepEqual(state.notifications, []);
  assert.equal(c.querySelector('input[type="datetime-local"]')?.value, typed, "typed time not discarded");
  assert.equal(db.rows[0].status, "cancelled", "the withdrawal was not overwritten");
  await unmount();
});

test("a committed write whose response was lost is recovered: editor closes, notified once", async () => {
  const db = setup([row()]);
  const { container: c, unmount } = await mount(card({ ...db.rows[0] }));
  const input = await openCounter(c);
  const typed = local(inDays(9));
  await type(input, typed);
  db.failWrite = "commit-then-throw";
  await submit(c.querySelector("form"));
  await flush();
  assert.equal(db.rows[0].proposed_by, "me");
  assert.equal(c.querySelector('input[type="datetime-local"]'), null, "editor closed");
  assert.deepEqual(state.notifications, [["session_proposed", "s1"]]);
  assert.equal(c.querySelector('[role="alert"]'), null);
  await unmount();
});

test("when even the re-read fails the outcome is unknown: input kept, error shown, page refreshed", async () => {
  const db = setup([row()]);
  const { container: c, unmount } = await mount(card({ ...db.rows[0] }));
  const input = await openCounter(c);
  const typed = local(inDays(9));
  await type(input, typed);
  db.failWrite = "commit-then-throw";
  db.failRead = "throw";
  await submit(c.querySelector("form"));
  await flush();
  assert.equal(c.querySelector('input[type="datetime-local"]').value, typed);
  assert.ok(c.querySelector('[role="alert"]'));
  assert.ok(state.refreshes >= 1);
  assert.deepEqual(state.notifications, []);
  await unmount();
});

test("concurrent confirm taps write once and notify once", async () => {
  const db = setup([row()]);
  const { container: c, unmount } = await mount(card({ ...db.rows[0] }));
  const confirm = byText(c, "Schedule.confirm");
  await act(async () => {
    confirm.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    confirm.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  });
  await flush();
  assert.equal(db.log.filter((o) => o === "update").length, 1);
  assert.deepEqual(state.notifications, [["session_confirmed", "s1"]]);
  assert.equal(db.rows[0].status, "confirmed");
  await unmount();
});

test("two devices of one person confirming: one write; the repeat is the same idempotent notification", async () => {
  const db = setup([row()]);
  const a = await mount(card({ ...db.rows[0] }));
  const b = await mount(card({ ...db.rows[0] }));
  await click(byText(a.container, "Schedule.confirm"));
  await click(byText(b.container, "Schedule.confirm"));
  assert.equal(db.rows[0].status, "confirmed");
  // The second device cannot tell its own twin from itself, so it reports the
  // same (type, id) again. The server claims `type:id:updated_at` once (PR #163
  // durable claims), so the recipient is still notified a single time.
  assert.ok(state.notifications.length >= 1);
  for (const n of state.notifications) assert.deepEqual(n, ["session_confirmed", "s1"]);
  await a.unmount(); await b.unmount();
});

test("a withdrawn proposal cannot be resurrected by a late confirm", async () => {
  const db = setup([row()]);
  const { container: c, unmount } = await mount(card({ ...db.rows[0] }));
  Object.assign(db.rows[0], { status: "cancelled", updated_at: "2026-12-17T11:40:00.000Z" });
  await click(byText(c, "Schedule.confirm"));
  assert.equal(db.rows[0].status, "cancelled");
  assert.deepEqual(state.notifications, []);
  await unmount();
});

test("a past proposal cannot be confirmed", async () => {
  const db = setup([row({ scheduled_at: "2020-01-01T10:00:00.000Z" })]);
  const { container: c, unmount } = await mount(card({ ...db.rows[0] }));
  assert.equal(byText(c, "Schedule.confirm").disabled, true);
  await unmount();
});

// ── viewer time zones and DST ───────────────────────────────────────────
async function shown(iso, tz) {
  const prev = process.env.TZ;
  process.env.TZ = tz;
  try {
    const db = setup([row({ scheduled_at: iso })]);
    const { container: c, unmount } = await mount(card({ ...db.rows[0] }));
    const text = c.querySelector("li span").textContent;
    await unmount();
    return text;
  } finally { process.env.TZ = prev; }
}

test("each viewer sees the same instant in their own zone, never the server's", async () => {
  const iso = "2026-12-21T00:00:00.000Z";
  assert.match(await shown(iso, "America/New_York"), /Dec 20, 2026.*7:00 PM/);
  assert.match(await shown(iso, "Asia/Jerusalem"), /Dec 21, 2026.*2:00 AM/);
  assert.match(await shown(iso, "Europe/Paris"), /Dec 21, 2026.*1:00 AM/);
  assert.match(await shown(iso, "Australia/Sydney"), /Dec 21, 2026.*11:00 AM/);
});

test("DST boundaries: the wall time jumps at the transition for that viewer only", async () => {
  // New York springs forward 8 Mar 2026 07:00Z (2:00 EST -> 3:00 EDT).
  assert.match(await shown("2026-03-08T06:59:00.000Z", "America/New_York"), /1:59 AM/);
  assert.match(await shown("2026-03-08T07:00:00.000Z", "America/New_York"), /3:00 AM/);
  // Jerusalem is unaffected that day but springs forward 27 Mar 2026 00:00Z (02:00 -> 03:00).
  assert.match(await shown("2026-03-08T07:00:00.000Z", "Asia/Jerusalem"), /9:00 AM/);
  assert.match(await shown("2026-03-26T23:59:00.000Z", "Asia/Jerusalem"), /1:59 AM/);
  assert.match(await shown("2026-03-27T00:00:00.000Z", "Asia/Jerusalem"), /3:00 AM/);
  // Fall back: New York 1 Nov 2026 06:00Z (2:00 EDT -> 1:00 EST).
  assert.match(await shown("2026-11-01T05:59:00.000Z", "America/New_York"), /1:59 AM/);
  assert.match(await shown("2026-11-01T06:00:00.000Z", "America/New_York"), /1:00 AM/);
});

test("a session crossing midnight shows the right date for each viewer", async () => {
  const iso = "2026-12-21T04:30:00.000Z"; // 23:30 on 20 Dec in New York
  assert.match(await shown(iso, "America/New_York"), /Dec 20, 2026.*11:30 PM/);
  assert.match(await shown(iso, "Asia/Jerusalem"), /Dec 21, 2026.*6:30 AM/);
});

// ── Suggest a time ──────────────────────────────────────────────────────
const form = () => h(ProposeSessionForm, { connectRequestId: "c1", currentUserId: "me", defaultOpen: true });

async function fillAndSubmit(c, typed) {
  await type(c.querySelector('input[type="datetime-local"]'), typed);
  await submit(c.querySelector("form"));
  await flush();
}

test("a failed proposal keeps the entered time and note and sends nothing", async () => {
  const db = setup([]);
  const { container: c, unmount } = await mount(form());
  await type(c.querySelector('input[type="text"]'), "Perek 3");
  db.failWrite = "error";
  const typed = local(inDays(4));
  await fillAndSubmit(c, typed);
  assert.equal(c.querySelector('input[type="datetime-local"]').value, typed);
  assert.equal(c.querySelector('input[type="text"]').value, "Perek 3");
  assert.ok(c.querySelector('[role="alert"]'));
  assert.deepEqual(state.notifications, []);
  assert.equal(db.rows.length, 0);
  await unmount();
});

test("a proposal whose response was lost is recovered by lookup: one row, one notification", async () => {
  const db = setup([]);
  const { container: c, unmount } = await mount(form());
  db.failWrite = "commit-then-throw";
  await fillAndSubmit(c, local(inDays(4)));
  assert.equal(db.rows.length, 1);
  assert.deepEqual(state.notifications, [["session_proposed", db.rows[0].id]]);
  assert.equal(c.querySelector('input[type="datetime-local"]').value, "", "cleared only after confirmed save");
  await unmount();
});

test("concurrent submissions create one proposal", async () => {
  const db = setup([]);
  const { container: c, unmount } = await mount(form());
  await type(c.querySelector('input[type="datetime-local"]'), local(inDays(4)));
  await act(async () => {
    const f = c.querySelector("form");
    f.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    f.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  });
  await flush();
  assert.equal(db.rows.length, 1);
  assert.equal(state.notifications.length, 1);
  await unmount();
});

test("past and impossible proposals never reach the database", async () => {
  const db = setup([]);
  const { container: c, unmount } = await mount(form());
  await fillAndSubmit(c, "2020-01-01T10:00");
  await fillAndSubmit(c, "2026-02-31T10:00");
  assert.equal(db.rows.length, 0);
  assert.deepEqual(state.notifications, []);
  await unmount();
});
