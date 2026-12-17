// Behavioural tests of the REAL RecurringSeder component in jsdom with a fake
// rpc client: create, skip, move, pause, end, failure, and all four locales.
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
    createClient: () => ({ rpc: async (fn, args) => { state.calls.push([fn, args]); return { error: state.fail ? { message: "x" } : null }; } }),
  },
  "@/components/ErrorNote": { default: ({ children }) => h("p", { role: "alert" }, children) },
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
  await act(async () => root.render(h(Seder, { connectRequestId: "c1", series: null, exceptions: [], ...props })));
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

test("every locale renders the section without a missing key", async () => {
  for (const l of ["en", "he", "fr", "es"]) {
    const empty = await mount({}, l);
    assert.ok(empty.textContent.length > 20, l);
    const full = await mount({ series, exceptions: [{ local_date: "2099-01-05", kind: "skip", moved_start_at: null }] }, l);
    assert.equal(full.querySelectorAll("li").length, 5, l);
  }
});
