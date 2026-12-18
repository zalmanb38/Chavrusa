import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
const src = readFileSync(new URL("../src/lib/geo-locale.ts", import.meta.url), "utf8");
const mod = { exports: {} };
new Function("module", "exports", ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports);
const g = mod.exports;
test("country picks the first-visit language: IL Hebrew, FR French, otherwise (or unknown) English", () => {
  assert.equal(g.countryDefaultLocale("IL"), "he");
  assert.equal(g.countryDefaultLocale("fr"), "fr");
  for (const c of ["US", "ES", "GB", "", null, undefined, "XX"]) assert.equal(g.countryDefaultLocale(c), "en", String(c));
});
test("an explicit language in the path is recognised, so it is never overridden", () => {
  const L = ["en", "he", "fr", "es"];
  for (const p of ["/he", "/fr/browse", "/es/library/x", "/en"]) assert.ok(g.hasLocalePrefix(p, L), p);
  for (const p of ["/", "/browse", "/hebrew", "/fr-ca", "/enx"]) assert.ok(!g.hasLocalePrefix(p, L), p);
});
test("the proxy applies the country only with no prefix and no saved language", () => {
  const s = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  assert.match(s, /!hasLocalePrefix\(request\.nextUrl\.pathname, routing\.locales\)/);
  assert.match(s, /!request\.cookies\.get\(LOCALE_COOKIE\)/);
  assert.match(s, /x-vercel-ip-country/);
});
