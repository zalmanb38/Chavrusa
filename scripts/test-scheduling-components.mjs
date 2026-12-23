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

const state = { refreshes: 0, notifications: [], db: null, messages: null };
const mocks = {
  "next-intl": {
    useTranslations: (ns) => (key) => (state.messages ? state.messages[ns][key] : `${ns}.${key}`),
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
  "@/components/SessionShareCalendar": { default: () => null },
  "@/components/UserText": { default: ({ children }) => h("span", null, children) },
  "@/components/SafetyReminder": { default: () => null },
};
loadTsx("lib/session-actions.ts", mocks).rereadConfig.delayMs = 0;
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
  await click(byText(c, state.messages ? state.messages.Schedule.suggestDifferentTime : "Schedule.suggestDifferentTime"));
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
  assert.equal(c.querySelector('[role="alert"]').textContent, "Schedule.counterSaveFailed");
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
  assert.equal(c.querySelector('[role="alert"]').textContent, "Schedule.counterSaveFailed");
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
  assert.equal(c.querySelector('[role="alert"]').textContent, "Auth.genericError", "not a definitive failure");
  assert.ok(state.refreshes >= 1);
  assert.deepEqual(state.notifications, []);
  // Submitting again after an unknown outcome reconciles instead of duplicating.
  db.failRead = null;
  await submit(c.querySelector("form"));
  await flush();
  assert.equal(c.querySelector('input[type="datetime-local"]'), null, "recovered on resubmit: editor closed");
  assert.deepEqual(state.notifications, [["session_proposed", "s1"]]);
  assert.equal(db.log.filter((o) => o === "update").length, 2);
  assert.equal(db.rows[0].proposed_by, "me");
  assert.equal(c.querySelector('[role="alert"]'), null, "no error after a successful save");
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
  } finally {
    // Assigning undefined would set the string "undefined", an invalid zone.
    if (prev === undefined) delete process.env.TZ;
    else process.env.TZ = prev;
  }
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

// ── wording, all four languages ─────────────────────────────────────────
import { readFileSync } from "node:fs";
const APPROVED = {
  en: "Couldn't save your suggested time. What you entered is still here. Please try again.",
  he: "לא הצלחנו לשמור את המועד שהוצע. הפרטים שהוזנו נשמרו בטופס. אפשר לנסות שוב.",
  fr: "Impossible d'enregistrer l'horaire proposé. Ce que vous avez saisi est conservé. Veuillez réessayer.",
  es: "No pudimos guardar el horario que propusiste. Lo que escribiste sigue aquí. Inténtalo de nuevo.",
};
const messagesFor = (l) => JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8"));

test("Schedule.counterSaveFailed is the approved text in en, he, fr and es", () => {
  for (const [l, text] of Object.entries(APPROVED)) assert.equal(messagesFor(l).Schedule.counterSaveFailed, text, l);
});

test("the Schedule namespace has identical keys in all four languages", () => {
  const keys = (l) => Object.keys(messagesFor(l).Schedule).sort().join();
  for (const l of ["he", "fr", "es"]) assert.equal(keys(l), keys("en"), l);
});

for (const l of ["en", "he", "fr", "es"]) {
  test(`failed counterproposal shows the approved message in ${l} and a successful save shows none`, async () => {
    state.messages = messagesFor(l);
    try {
      const db = setup([row()]);
      const { container: c, unmount } = await mount(card({ ...db.rows[0] }));
      const input = await openCounter(c);
      const typed = local(inDays(9));
      await type(input, typed);
      db.failWrite = "error";
      await submit(c.querySelector("form"));
      await flush();
      const alert = c.querySelector('[role="alert"]');
      assert.equal(alert.textContent, APPROVED[l]);
      assert.equal(c.querySelector('input[type="datetime-local"]').value, typed);
      // retry succeeds: error gone, editor closed
      await submit(c.querySelector("form"));
      await flush();
      assert.equal(c.querySelector('[role="alert"]'), null);
      assert.equal(c.querySelector('input[type="datetime-local"]'), null);
      assert.deepEqual(state.notifications, [["session_proposed", "s1"]]);
      await unmount();
    } finally { state.messages = null; }
  });
}

// ─── moving a confirmed session (migration 0075) ────────────────────────
const { arrangeSessions } = loadTsx("lib/sessions.ts", mocks);
const confirmed = (over = {}) => row({ status: "confirmed", replaces_session_id: null, ...over });
const list = (rows) => h("ul", null, arrangeSessions(rows).map(({ session, move }) =>
  h(SessionCard, { key: session.id, session: { ...session }, move, currentUserId: "me", otherUserName: "Dovid" })));
const MOVE = "Schedule.suggestDifferentTime";

test("suggesting a different time for a confirmed session adds a proposal and leaves the session alone", async () => {
  const db = setup([confirmed({ note: "Perek 3" })]);
  const before = { ...db.rows[0] };
  const { container: c, unmount } = await mount(list(db.rows));
  await click(byText(c, MOVE));
  const when = inDays(9);
  await type(c.querySelector('input[type="datetime-local"]'), local(when));
  await submit(c.querySelector("form"));
  await flush();
  assert.deepEqual(db.rows[0], before);
  assert.equal(db.rows.length, 2);
  assert.equal(db.rows[1].replaces_session_id, "s1");
  assert.equal(db.rows[1].proposed_by, "me");
  assert.equal(db.rows[1].note, "Perek 3");
  assert.equal(db.rows[1].scheduled_at, when.toISOString());
  assert.deepEqual(state.notifications, [["session_proposed", "new-2"]]);
  assert.ok(!db.log.includes("update"));
  await unmount();
});

test("a refused move keeps the typed time; one that lost the race refreshes instead", async () => {
  const db = setup([confirmed()]);
  const { container: c, unmount } = await mount(list(db.rows));
  await click(byText(c, MOVE));
  const typed = local(inDays(9));
  await type(c.querySelector('input[type="datetime-local"]'), typed);
  db.failWrite = "error";
  await submit(c.querySelector("form"));
  await flush();
  assert.equal(c.querySelector('[role="alert"]').textContent, "Schedule.counterSaveFailed");
  assert.equal(c.querySelector('input[type="datetime-local"]').value, typed);
  const real = db.client.from;
  db.client.from = (t) => ({ ...real(t), insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { code: "42501" } }) }) }) });
  await submit(c.querySelector("form"));
  await flush();
  assert.equal(c.querySelector('[role="alert"]'), null);
  assert.equal(state.refreshes, 1);
  assert.deepEqual(state.notifications, []);
  await unmount();
});

test("the button is offered only when a move is possible", async () => {
  const offered = async (rows) => {
    setup(rows);
    const { container: c, unmount } = await mount(list(rows));
    const n = [...c.querySelectorAll("button")].filter((b) => b.textContent === MOVE).length;
    await unmount();
    return n;
  };
  assert.equal(await offered([confirmed()]), 1);
  assert.equal(await offered([row({ status: "confirmed" })]), 0, "database without 0075");
  assert.equal(await offered([confirmed({ scheduled_at: inDays(-2).toISOString() })]), 0, "already happened");
  assert.equal(await offered([confirmed({ status: "cancelled" })]), 0, "cancelled");
  assert.equal(await offered([confirmed(), row({ id: "s2", proposed_by: "me", replaces_session_id: "s1" })]), 0, "one is already open");
});

test("the person answering sees which time they would be giving up", async () => {
  const rows = [confirmed(), row({ id: "s2", scheduled_at: inDays(9).toISOString(), replaces_session_id: "s1" })];
  setup(rows);
  const { container: c, unmount } = await mount(list(rows));
  const dels = c.querySelectorAll("del");
  assert.equal(dels.length, 1);
  assert.equal(dels[0].textContent, c.querySelector("li span").textContent, "the original's own time");
  assert.ok(byText(c, "Schedule.confirm"));
  await unmount();
});

test("an agreed move reads as one session; a declined one leaves the original; a cancelled session stays listed", () => {
  const ids = (rows) => arrangeSessions(rows).map(({ session, move }) => session.id + (move.from ? "*" : ""));
  const o = (status) => confirmed({ status });
  const m = (status, over = {}) => row({ id: "s2", status, replaces_session_id: "s1", scheduled_at: inDays(9).toISOString(), ...over });
  assert.deepEqual(ids([o("cancelled"), m("confirmed")]), ["s2*"]);
  assert.deepEqual(ids([o("confirmed"), m("cancelled")]), ["s1", "s2"]);
  assert.deepEqual(ids([o("cancelled"), m("cancelled")]), ["s1", "s2"]);
  assert.deepEqual(ids([o("cancelled"), m("cancelled"), m("confirmed", { id: "s3", replaces_session_id: "s2" })]), ["s3*"]);
  assert.deepEqual(ids([o("confirmed"), m("confirmed")]), ["s1", "s2"], "agreed after the original took place");
  assert.deepEqual(ids([row()]), ["s1"]);
});

// ─── cancelling a confirmed session ─────────────────────────────────────
const CANCEL = "Schedule.cancel", YES = "Schedule.cancelSessionYes", KEEP = "Schedule.cancelSessionKeep";

test("either person can cancel a confirmed session, and is asked first", async () => {
  for (const proposed_by of ["me", "other"]) {
    const db = setup([confirmed({ proposed_by })]);
    const { container: c, unmount } = await mount(list(db.rows));
    await click(byText(c, CANCEL));
    assert.equal(db.rows[0].status, "confirmed", "asking changes nothing");
    assert.match(c.textContent, /Schedule\.cancelSessionQuestion/);
    await click(byText(c, YES));
    assert.equal(db.rows[0].status, "cancelled");
    assert.equal(state.refreshes, 1);
    assert.deepEqual(state.notifications, [], "no email or text: the in-app notice comes from the database (0077)");
    await unmount();
  }
});

test("keeping the session changes nothing and puts the buttons back", async () => {
  const db = setup([confirmed()]);
  const { container: c, unmount } = await mount(list(db.rows));
  await click(byText(c, CANCEL));
  assert.equal(document.activeElement.textContent, KEEP, "Enter or Space keeps the session");
  await click(byText(c, KEEP));
  assert.ok(byText(c, CANCEL) && byText(c, MOVE)); assert.equal(byText(c, YES), undefined);
  assert.ok(!db.log.includes("update"));
  await unmount();
});

test("cancelling is offered for a confirmed session that has not begun, also while a move is open or without 0075", async () => {
  const offered = async (rows) => {
    setup(rows);
    const { container: c, unmount } = await mount(list(rows));
    const n = [...c.querySelectorAll("li")[0].querySelectorAll("button")].filter((b) => b.textContent === CANCEL).length;
    await unmount();
    return n;
  };
  assert.equal(await offered([confirmed()]), 1);
  assert.equal(await offered([row({ status: "confirmed" })]), 1, "database without 0075");
  assert.equal(await offered([confirmed(), row({ id: "s2", proposed_by: "me", replaces_session_id: "s1" })]), 1, "a move is open");
  assert.equal(await offered([confirmed({ scheduled_at: inDays(-2).toISOString() })]), 0, "already happened");
  assert.equal(await offered([confirmed({ status: "cancelled" })]), 0, "already cancelled");
});

test("a failed cancellation says so and leaves the session confirmed", async () => {
  const db = setup([confirmed()]);
  const { container: c, unmount } = await mount(list(db.rows));
  await click(byText(c, CANCEL));
  db.failWrite = "error";
  await click(byText(c, YES));
  assert.equal(db.rows[0].status, "confirmed");
  assert.equal(c.querySelector('[role="alert"]').textContent, "Auth.genericError");
  await unmount();
});

test("the approved cancelling wording is in every language", () => {
  const want = {
    en: ["Cancel", "Cancel this session?", "Yes, cancel", "Keep session"],
    he: ["ביטול", "לבטל את המפגש?", "כן, לבטל", "להשאיר את המפגש"],
    fr: ["Annuler", "Annuler cette séance ?", "Oui, annuler", "Garder la séance"],
    es: ["Cancelar", "¿Cancelar esta sesión?", "Sí, cancelar", "Mantener la sesión"],
  };
  for (const [l, w] of Object.entries(want)) {
    const s = messagesFor(l).Schedule;
    assert.deepEqual([s.cancel, s.cancelSessionQuestion, s.cancelSessionYes, s.cancelSessionKeep], w, l);
  }
});

test("the suggest form leaves its limits to the browser: none in the server's HTML, local ones after hydration", async () => {
  setup([]);
  const html = require("react-dom/server").renderToString(form());
  assert.match(html, /type="datetime-local"/);
  assert.doesNotMatch(html, / (min|max)="/, "the server's clock is in UTC");
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);
  const errors = [];
  const real = console.error;
  console.error = (...a) => errors.push(a.join(" "));
  let root;
  try {
    await act(async () => { root = require("react-dom/client").hydrateRoot(container, form()); });
  } finally { console.error = real; }
  assert.deepEqual(errors, [], "no hydration mismatch");
  const { min, max } = container.querySelector('input[type="datetime-local"]');
  const ahead = new Date(min).getTime() - Date.now();
  assert.ok(ahead > -60_000 && ahead <= 60_000, `the next minute, local: ${min}`);
  assert.ok(max > min);
  await act(async () => root.unmount());
});
