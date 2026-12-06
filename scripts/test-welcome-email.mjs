// Run with node --test scripts/test-welcome-email.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const src = readFileSync(new URL("../src/lib/welcome-email-template.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = { exports: {} };
runInNewContext(outputText, {
  module: mod, exports: mod.exports,
  require: () => ({ SITE_URL: "https://chavrusalink.com" }),
});
const { renderWelcomeHtml, renderWelcomeText } = mod.exports;
const LOCALES = ["en", "he", "fr", "es"];
const msgs = Object.fromEntries(LOCALES.map((l) => [l,
  JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8")).WelcomeEmail]));

const build = (l, unsub = true) => {
  const t = msgs[l];
  const copy = { heading: t.heading, paragraphs: [t.p1, t.p2, t.p3], action: t.action,
    safetyHeading: t.safetyHeading, safetyBody: t.safetyBody, safetyLink: t.safetyLink,
    wish: t.wish, team: t.team, questions: t.questions, contact: t.contact,
    manage: t.manage, unsubscribe: t.unsubscribe };
  const base = `https://chavrusalink.com/${l}`;
  const links = { action: `${base}/profile`, safety: `${base}/safety`, contact: `${base}/contact`,
    manage: `${base}/profile#sec-email`, unsubscribe: unsub ? `${base}/unsubscribe?t=abc` : null };
  return { html: renderWelcomeHtml(copy, links, l), text: renderWelcomeText(copy, links), links, t };
};

test("every locale has the full welcome copy", () => {
  for (const l of LOCALES) for (const k of ["subject","heading","p1","p2","p3","action","safetyHeading","safetyBody","safetyLink","wish","team","questions","contact","manage","unsubscribe"])
    assert.ok(msgs[l][k], `${l}.${k}`);
});

test("links stay in the member's locale", () => {
  for (const l of LOCALES) {
    const { html, text } = build(l);
    for (const path of ["/profile\"", "/safety\"", "/contact\"", "/unsubscribe?t=abc\""])
      assert.ok(html.includes(`https://chavrusalink.com/${l}${path}`), `${l} ${path}`);
    assert.ok(text.includes(`/${l}/safety`));
  }
});

test("Hebrew is genuinely RTL with isolated brand names; header stays LTR", () => {
  const { html } = build("he");
  assert.match(html, /<html lang="he" dir="rtl">/);
  assert.ok(html.includes('<bdi dir="ltr">Chavrusa Link</bdi>'));
  assert.ok(html.includes('dir="ltr" style="text-align:left;border-bottom'));
  assert.ok(html.includes('<h1 dir="rtl"'));
  assert.ok(!/<p dir="ltr"[^>]*>[^<]*[֐-׿]/.test(html));
});

test("non-Hebrew locales are LTR and plain text is complete", () => {
  for (const l of ["en", "fr", "es"]) assert.match(build(l).html, /dir="ltr">\s*<head>/);
  const { text, t } = build("en");
  for (const k of ["heading","p1","p2","p3","safetyHeading","safetyBody","wish","team"]) assert.ok(text.includes(t[k]));
});

test("unsubscribe link omitted only when no token", () => {
  assert.ok(build("en").html.includes("Unsubscribe"));
  assert.ok(!build("en", false).html.includes(">Unsubscribe<"));
});

test("French punctuation uses non-breaking spaces", () => {
  for (const [k, v] of Object.entries(msgs.fr)) assert.ok(!/ [!?:;]/.test(v), `fr.${k}`);
  assert.ok(msgs.fr.heading.endsWith(" !"));
  assert.ok(msgs.fr.questions.endsWith(" ?"));
});
