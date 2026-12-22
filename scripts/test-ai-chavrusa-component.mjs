// The real chat component in jsdom: consent first, coded refusals become the
// translated message, citations link correctly. No network, no database.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { loadTsx, setupDom } from "./component-harness.mjs";

const require = createRequire(import.meta.url);
setupDom();
const React = require("react");
const { act } = React;
const { createRoot } = require("react-dom/client");

const writes = [];
const table = {
  insert: async (row) => { writes.push(["insert", row]); return { error: null }; },
  delete: () => ({ eq: async (_c, id) => { writes.push(["delete", id]); return { error: null }; } }),
};
const AiChavrusa = loadTsx("components/AiChavrusa.tsx", {
  "next-intl": { useTranslations: () => (k) => k, useLocale: () => "en" },
  "@/i18n/navigation": { Link: ({ href, children }) => React.createElement("a", { href: `/en${href}` }, children) },
  "@/lib/supabase/client": { createClient: () => ({ from: () => table }) },
}).default;

const flush = () => act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
const button = (c, text) => [...c.querySelectorAll("button")].find((b) => b.textContent === text);
const click = async (el) => { await act(async () => { el.click(); }); await flush(); };

test("consent, question, sources, refusal and withdrawal", async () => {
  let reply;
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push([url, JSON.parse(init.body)]); return { json: async () => reply }; };

  const c = document.createElement("div");
  document.body.appendChild(c);
  const root = createRoot(c);
  await act(async () => root.render(React.createElement(AiChavrusa, { memberId: "m1", consented: false })));
  assert.equal(c.querySelector("textarea"), null, "no question box before consent");
  await click(button(c, "consentAgree"));
  assert.deepEqual(writes[0], ["insert", { member_id: "m1" }]);

  const box = c.querySelector("textarea");
  const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
  await act(async () => { set.call(box, "Berachos 2a"); box.dispatchEvent(new window.Event("input", { bubbles: true })); });
  const submit = async () => {
    await act(async () => { c.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); });
    await flush();
  };

  reply = { status: "ok", answer: "See S1.", citations: [
    { id: "S1", title: "Berachos", href: "/library/berachos", provider: null, referenceLabel: null },
    { id: "S2", title: "Shiur", href: "javascript:alert(1)", provider: null, referenceLabel: null },
  ] };
  await submit();
  assert.deepEqual(sent[0], ["/api/ai-chavrusa", { question: "Berachos 2a", locale: "en", mode: "find", level: "beginner" }]);
  const links = [...c.querySelectorAll("a")].map((a) => a.getAttribute("href"));
  assert.deepEqual(links, ["/en/library/berachos"], "only safe links");

  // Choose a mode, level and reference; AI-written parts render apart from sources.
  await click(c.querySelector('input[value="review"]'));
  await click(c.querySelector('input[value="advanced"]'));
  const ref = c.querySelector("#ai-reference");
  const setIn = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  await act(async () => { setIn.call(ref, "Perek 2"); ref.dispatchEvent(new window.Event("input", { bubbles: true })); });
  reply = { status: "ok", answer: "A.", background: "Context.", questions: ["Q one?", "Q two?"], citations: [{ id: "S1", title: "Berachos", href: "/library/berachos", provider: null, referenceLabel: null }] };
  await submit();
  assert.deepEqual(sent[1][1], { question: "Berachos 2a", locale: "en", mode: "review", level: "advanced", scope: { reference: "Perek 2" } });
  const heads = [...c.querySelectorAll("h2")].map((h) => h.textContent);
  assert.deepEqual(heads, ["answerTitle", "questionsTitle", "backgroundTitle", "sources"]);
  assert.equal(c.querySelectorAll("ol li").length, 2);
  assert.ok(c.textContent.includes("reminder"));

  reply = { status: "refused", reason: "self_harm" };
  await submit();
  assert.equal(c.querySelector('[role="alert"]').textContent, "selfHarm");

  reply = { error: "not_found" };
  await submit();
  assert.equal(c.querySelector('[role="alert"]').textContent, "unavailable");

  await click(button(c, "withdraw"));
  assert.deepEqual(writes[1], ["delete", "m1"]);
  assert.ok(button(c, "consentAgree"));
  await act(async () => root.unmount());
});

test("the demo consent text replaces the provider disclosure only in demo mode", async () => {
  for (const [demo, shown, hidden] of [[true, "consentSendDemo", "consentSend"], [false, "consentSend", "consentSendDemo"]]) {
    const c = document.createElement("div");
    document.body.appendChild(c);
    const root = createRoot(c);
    await act(async () => root.render(React.createElement(AiChavrusa, { memberId: "m1", consented: false, demo })));
    const lines = [...c.querySelectorAll("p")].map((p) => p.textContent);
    assert.ok(lines.includes(shown));
    assert.ok(!lines.includes(hidden));
    await act(async () => root.unmount());
  }
});

test("switching the shelf item updates text the picker filled in, never the member's own words", async () => {
  const c = document.createElement("div");
  document.body.appendChild(c);
  const root = createRoot(c);
  const choices = [{ key: "a", workId: "W1", reference: "2", title: "First 2" }, { key: "b", workId: "W2", reference: null, title: "Second" }];
  await act(async () => root.render(React.createElement(AiChavrusa, { memberId: "m1", consented: true, choices })));
  const pick = async (v) => { const s = c.querySelector("#ai-shelf"); await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set.call(s, v); s.dispatchEvent(new window.Event("change", { bubbles: true })); }); };
  const box = () => c.querySelector("#ai-question");
  await pick("a");
  assert.equal(box().value, "First 2");
  await pick("b");
  assert.equal(box().value, "Second");
  assert.equal(c.querySelector("#ai-reference").value, "");
  await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set.call(box(), "My own question"); box().dispatchEvent(new window.Event("input", { bubbles: true })); });
  await pick("a");
  assert.equal(box().value, "My own question");
  await act(async () => root.unmount());
});
