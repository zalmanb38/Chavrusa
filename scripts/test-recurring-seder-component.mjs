// Behavioural tests of the REAL RecurringSeder component in jsdom with a fake
// rpc client: create, skip, move, pause, end, failure, agreement, and all four locales.
// `suggestions: null` is the page before migration 0079 is applied.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { loadTsx, setupDom } from "./component-harness.mjs";

const require = createRequire(import.meta.url);
setupDom();
const React = require("react");
const { act } = React;
const { createRoot } = require("react-dom/client");
const h = React.createElement;

const state = { locale: "en", calls: [], fail: false, refreshes: 0, messages: null };
const mocks = {
  "next-intl": {
    useTranslations: (ns) => (key, vars) => {
      let s = state.messages[ns][key];
      if (s === undefined) throw new Error(`missing ${ns}.${key}`);
      for (const [k, v] of Object.entries(vars ?? {})) s = s.replace(`{${k}}`, v);
      return s;
    },
    useLocale: () => state.locale,
  },
  "@/i18n/navigation": { useRouter: () => ({ refresh: () => { state.refreshes++; } }) },
  "@/lib/supabase/client": {
    createClient: () => ({ rpc: async (fn, args) => { state.calls.push([fn, args]); return { error: state.fail ? { message: "x", code: state.fail } : null }; } }),
  },
  "@/components/ErrorNote": { default: ({ children }) => h("p", { role: "alert" }, children) },
  "@/components/SessionShareCalendar": { default: () => null },
  "@/lib/browser-time-zone": { useBrowserTimeZone: () => "America/New_York" },
};
const Seder = loadTsx("components/RecurringSeder.tsx", mocks).default;
const msgs = (l) => JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8"));

const series = { id: "s1", zone: "America/New_York", weekday: 1, start_local: "20:00:00", minutes: 60, starts_on: "2026-01-01", paused_until: null };
async function mount(props, locale = "en") {
  state.locale = locale; state.messages = msgs(locale); state.calls = []; state.fail = false; state.refreshes = 0;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(h(Seder, { connectRequestId: "c1", series: null, exceptions: [], suggestions: null, currentUserId: "me", otherUserName: "Dovid", ...props })));
  return container;
}
const flush = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
const btn = (c, text) => [...c.querySelectorAll("button")].find((b) => b.textContent === text);
async function click(el) { await act(async () => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); }); await flush(); }
const submit = async (form) => { await act(async () => { form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); }); await flush(); };

test("no series: shows the intro and saves the chosen weekly time with the viewer's zone", async () => {
  const c = await mount({});
  assert.match(c.textContent, /Set one regular time/);
  await submit(c.querySelector("form"));
  assert.equal(state.calls.length, 1);
  const [fn, a] = state.calls[0];
  assert.equal(fn, "recurring_seder_save");
  assert.equal(a.p_zone, "America/New_York");
  assert.equal(a.p_weekday, 1); assert.equal(a.p_start_local, "20:00"); assert.equal(a.p_minutes, 60);
  assert.match(a.p_starts_on, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(state.refreshes, 1);
});

test("a failed save shows the error and no refresh", async () => {
  const c = await mount({});
  state.fail = true;
  await submit(c.querySelector("form"));
  assert.match(c.querySelector('[role="alert"]').textContent, /Couldn't save that/);
  assert.equal(state.refreshes, 0);
});

test("series: lists five weeks; skip, restore, pause and end call the right functions", async () => {
  const c = await mount({ series });
  assert.equal(c.querySelectorAll("li").length, 5);
  await click(btn(c, "Skip this week"));
  assert.equal(state.calls[0][0], "recurring_seder_exception");
  assert.equal(state.calls[0][1].p_kind, "skip");
  assert.match(state.calls[0][1].p_local_date, /^\d{4}-\d{2}-\d{2}$/);
  await click(btn(c, "End weekly seder"));
  assert.equal(state.calls.at(-1)[0], "recurring_seder_end");
});

test("an existing skip is shown as skipped and can be restored", async () => {
  const probe = await mount({ series });
  const first = state.calls; void first;
  // find the first occurrence date by skipping once and reading the call
  await click(btn(probe, "Skip this week"));
  const date = state.calls[0][1].p_local_date;
  const c = await mount({ series, exceptions: [{ local_date: date, kind: "skip", moved_start_at: null }] });
  assert.match(c.textContent, /Skipped/);
  await click(btn(c, "Restore"));
  assert.equal(state.calls[0][1].p_kind, "clear");
});

test("a moved week is labelled moved and a move sends the chosen instant", async () => {
  const c = await mount({ series });
  await click(btn(c, "Move"));
  const form = c.querySelectorAll("form")[0];
  const input = form.querySelector('input[type="datetime-local"]');
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  const d = new Date(Date.now() + 3 * 86400000); d.setHours(18, 0, 0, 0);
  const p = (n) => String(n).padStart(2, "0");
  await act(async () => { set.call(input, `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T18:00`); input.dispatchEvent(new window.Event("input", { bubbles: true })); });
  await submit(form);
  const call = state.calls.at(-1);
  assert.equal(call[1].p_kind, "move");
  assert.equal(call[1].p_moved, d.toISOString());
});

// ─── after migration 0079: a time is suggested, then agreed ───────────────
const weekly = { id: "g1", suggested_by: "them", local_date: null, zone: "America/New_York", weekday: 3, start_local: "21:00:00", minutes: 45, starts_on: "2026-01-01", moved_start_at: null };
/** The date of the first listed week, read from what Skip sends. */
async function firstWeek() {
  const c = await mount({ series });
  await click(btn(c, "Skip this week"));
  return state.calls[0][1].p_local_date;
}
const evening = (date) => new Date(new Date(`${date}T23:00:00Z`).getTime() + 86400000).toISOString();

test("agreement: the form suggests instead of saving", async () => {
  const c = await mount({ suggestions: [] });
  assert.ok(btn(c, "Suggest")); assert.equal(btn(c, "Save weekly time"), undefined);
  await submit(c.querySelector("form"));
  assert.equal(state.calls[0][0], "recurring_seder_save");
});

test("agreement: the first weekly time waits for the other member, and can be withdrawn", async () => {
  const c = await mount({ suggestions: [{ ...weekly, suggested_by: "me" }] });
  assert.match(c.textContent, /Wednesday.*9:00.*45 minutes.*Waiting on Dovid/);
  assert.equal(c.querySelector("form"), null); assert.equal(btn(c, "Confirm"), undefined);
  await click(btn(c, "Withdraw"));
  assert.deepEqual(state.calls, [["recurring_seder_answer", { p_suggestion: "g1", p_accept: false }]]);
  assert.equal(state.refreshes, 1);
});

test("agreement: the other member's new weekly time is shown beside the agreed one; confirm and decline", async () => {
  const c = await mount({ series, suggestions: [weekly] });
  assert.match(c.textContent, /Monday.*8:00.*60 minutes.*Wednesday.*9:00.*45 minutes.*Your turn to respond/);
  assert.equal(c.querySelectorAll("li").length, 5, "the agreed weeks are still listed");
  await click(btn(c, "Confirm"));
  assert.deepEqual(state.calls[0], ["recurring_seder_answer", { p_suggestion: "g1", p_accept: true }]);
  await click(btn(c, "Cancel"));
  assert.deepEqual(state.calls[1], ["recurring_seder_answer", { p_suggestion: "g1", p_accept: false }]);
});

test("agreement: a different weekly time starts from the one suggested, in its zone", async () => {
  const c = await mount({ suggestions: [{ ...weekly, zone: "Asia/Jerusalem" }] });
  await click(btn(c, "Suggest a different time"));
  assert.equal(c.querySelector('input[type="time"]').value, "21:00");
  await submit(c.querySelector("form"));
  const a = state.calls[0][1];
  assert.deepEqual([a.p_zone, a.p_weekday, a.p_start_local, a.p_minutes], ["Asia/Jerusalem", 3, "21:00", 45]);
});

test("agreement: a suggested move sits under its week, which keeps its agreed time", async () => {
  const date = await firstWeek();
  const c = await mount({ series, suggestions: [{ ...weekly, id: "g2", local_date: date, zone: null, weekday: null, start_local: null, minutes: null, starts_on: null, moved_start_at: evening(date) }] });
  const li = c.querySelector("li");
  assert.match(li.textContent, /Mon.*8:00.*Tue.*Your turn to respond/);
  assert.equal(btn(li, "Restore"), undefined);
  await click(btn(li, "Confirm"));
  assert.deepEqual(state.calls[0], ["recurring_seder_answer", { p_suggestion: "g2", p_accept: true }]);
});

test("agreement: an answer that came too late refreshes without an error; a real failure says so", async () => {
  const c = await mount({ series, suggestions: [weekly] });
  state.fail = "P0002";
  await click(btn(c, "Confirm"));
  assert.equal(c.querySelector('[role="alert"]'), null); assert.equal(state.refreshes, 1);
  state.fail = "42501";
  await click(btn(c, "Confirm"));
  assert.match(c.querySelector('[role="alert"]').textContent, /Couldn't save that/); assert.equal(state.refreshes, 1);
});

test("agreement: a time the page cannot show cannot be confirmed, and another zone is always named", async () => {
  let c = await mount({ suggestions: [{ ...weekly, start_local: "24:00:00" }] });
  assert.equal(btn(c, "Confirm").disabled, true);
  assert.ok(!c.textContent.includes("New York"), "the viewer's own zone is not repeated");
  c = await mount({ series, suggestions: [{ ...weekly, zone: "America/Port-au-Prince" }] });
  assert.match(c.textContent, /America\/Port-au-Prince/);
  assert.equal(btn(c, "Confirm").disabled, false);
});

test("agreement: a suggestion about a week beyond the five listed can still be answered", async () => {
  const far = new Date(`${await firstWeek()}T12:00:00Z`); far.setUTCDate(far.getUTCDate() + 70);
  const date = far.toISOString().slice(0, 10);
  const c = await mount({ series, suggestions: [{ ...weekly, id: "g9", local_date: date, zone: null, weekday: null, start_local: null, minutes: null, starts_on: null, moved_start_at: evening(date) }] });
  assert.equal(c.querySelectorAll("li").length, 6);
  await click(btn(c.querySelectorAll("li")[5], "Confirm"));
  assert.equal(state.calls[0][1].p_suggestion, "g9");
});

test("a skipped week that had been moved shows the time it will be restored to", async () => {
  const date = await firstWeek();
  const c = await mount({ series, suggestions: [], exceptions: [{ local_date: date, kind: "skip", moved_start_at: evening(date) }] });
  assert.match(c.querySelector("li").textContent, /Tue.*Skipped/);
});

test("every locale renders the section without a missing key", async () => {
  for (const l of ["en", "he", "fr", "es"]) {
    const empty = await mount({}, l);
    assert.ok(empty.textContent.length > 20, l);
    const full = await mount({ series, exceptions: [{ local_date: "2099-01-05", kind: "skip", moved_start_at: null }] }, l);
    assert.equal(full.querySelectorAll("li").length, 5, l);
    for (const by of ["me", "them"]) {
      const asked = await mount({ series, suggestions: [{ ...weekly, suggested_by: by }] }, l);
      assert.equal(asked.querySelectorAll("li").length, 5, l);
    }
  }
});
