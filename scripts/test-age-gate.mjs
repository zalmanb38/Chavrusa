// Run with node --test scripts/test-age-gate.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/age-gate.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = { exports: {} };
runInNewContext(outputText, { module: mod, exports: mod.exports });
const { ageGateApplies, ageGateNext } = mod.exports;
const LOCALES = ["en", "he", "fr", "es"];

test("member pages are gated in every locale", () => {
  for (const l of LOCALES) {
    for (const p of ["/browse", "/requests", "/profile", "/matches/abc", "/admin", "/admin/users", "/browse/"]) {
      assert.equal(ageGateApplies(`/${l}${p}`, LOCALES), true, `/${l}${p}`);
    }
  }
});

test("help, legal, sign-in and recovery pages stay open", () => {
  for (const l of LOCALES) {
    for (const p of ["", "/", "/confirm-age", "/login", "/signup", "/forgot-password", "/reset-password",
      "/contact", "/safety", "/terms", "/privacy", "/about", "/unsubscribe", "/contact/"]) {
      assert.equal(ageGateApplies(`/${l}${p}`, LOCALES), false, `/${l}${p}`);
    }
  }
});

test("paths without a locale prefix are left alone", () => {
  for (const p of ["/", "/auth/callback", "/browse", "/api/notify", "/xx/browse"]) {
    assert.equal(ageGateApplies(p, LOCALES), false, p);
  }
});

test("next keeps same-site paths with their query", () => {
  assert.equal(ageGateNext("/he/browse?topic=gemara&linked=1", "he"), "/he/browse?topic=gemara&linked=1");
  assert.equal(ageGateNext(["/en/requests"], "en"), "/en/requests");
});

test("next refuses anything that could leave the site or loop", () => {
  for (const bad of [undefined, null, "", "https://evil.example", "//evil.example", "/\\evil.example",
    "/en/../x", "/en/%2e%2e/x", "/en/a%2fb", "javascript:alert(1)", "/en/confirm-age", "/en/confirm-age/?next=/x",
    "/en/ browse", "/en/\u0000x"]) {
    assert.equal(ageGateNext(bad, "fr"), "/fr/profile", String(bad));
  }
});
