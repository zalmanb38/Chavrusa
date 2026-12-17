// Run with node --test scripts/test-auth-emails.mjs
// Renders the account emails (sign-up, reset, email change) in all four
// languages from synthetic data. Nothing is sent. Set EMAIL_PREVIEW_DIR to
// also write the HTML for a visual check.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const src = readFileSync(new URL("../src/lib/email-template.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const mod = { exports: {} };
runInNewContext(outputText, { module: mod, exports: mod.exports,
  require: () => ({ SITE_URL: "https://chavrusalink.com" }) });
const { renderEmailHtml, renderEmailText } = mod.exports;

const LOCALES = ["en", "he", "fr", "es"];
const KINDS = ["signup", "recovery", "emailChangeCurrent", "emailChangeNew"];
const PARTS = ["Subject", "Heading", "Body", "Action", "Footnote"];
const msgs = Object.fromEntries(LOCALES.map((l) => [l,
  JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8")).AuthEmail]));
const URL_ = "https://example.invalid/auth/v1/verify?token=T&type=signup&redirect_to=https%3A%2F%2Fchavrusalink.com%2Fen";

for (const l of LOCALES) {
  for (const kind of KINDS) {
    test(`${l} ${kind}: complete, rendered, escaped`, () => {
      const t = msgs[l];
      for (const p of PARTS) {
        assert.ok(t[kind + p]?.trim(), `${l}.${kind}${p} missing`);
        assert.ok(!/AuthEmail\./.test(t[kind + p]));
      }
      const paragraphs = [t[`${kind}Body`]];
      if (kind.startsWith("emailChange")) {
        const addr = t.emailChangeAddresses.replace("{current}", "a@example.invalid").replace("{next}", "b@example.invalid");
        assert.ok(!/[{}]/.test(addr), `${l} address line has unresolved placeholder`);
        paragraphs.push(addr);
      }
      assert.ok(!/[{}]/.test(paragraphs[0]), `${l}.${kind}Body has a placeholder`);
      const content = { heading: t[`${kind}Heading`], paragraphs,
        action: { label: t[`${kind}Action`], url: URL_ }, footnote: t[`${kind}Footnote`] };
      const html = renderEmailHtml(content, l);
      const text = renderEmailText(content, l);
      assert.match(html, l === "he" ? /dir="rtl"/ : /dir="ltr"/);
      assert.ok(html.includes("redirect_to=https%3A%2F%2Fchavrusalink.com%2Fen") || html.includes("&amp;redirect_to"), "action link intact");
      assert.ok(html.includes(content.heading.replace(/&/g, "&amp;")) || html.includes(content.heading));
      assert.ok(text.includes("token=T&type=signup"), "plain text carries the full link");
      if (process.env.EMAIL_PREVIEW_DIR) {
        mkdirSync(process.env.EMAIL_PREVIEW_DIR, { recursive: true });
        writeFileSync(`${process.env.EMAIL_PREVIEW_DIR}/${kind}-${l}.html`, html);
      }
    });
  }
}
