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

test("only the member's own learning data page is exempt from the Learning Center", () => {
  for (const l of LOCALES) {
    for (const p of ["/learning/your-data", "/learning/your-data/"]) {
      assert.equal(ageGateApplies(`/${l}${p}`, LOCALES), false, `/${l}${p}`);
    }
    for (const p of ["/learning", "/learning/shelf", "/learning/settings", "/learning/your-data/x", "/learning/your-datax",
      "/learning/Your-Data", "/learning//your-data", "/learning/your-data/../shelf", "/your-data", "/profile/learning/your-data"]) {
      assert.equal(ageGateApplies(`/${l}${p}`, LOCALES), true, `/${l}${p}`);
    }
  }
});

test("the Torah Library is public in every locale and needs no confirmation", () => {
  for (const l of LOCALES) {
    for (const p of ["/library", "/library/", "/library/W0041-talmud-bavli-berachos", "/library/S-W1-talmud-bavli-berachos", "/library/resources", "/library/pathway/S-P1", "/library/subject/gemara"]) {
      assert.equal(ageGateApplies(`/${l}${p}`, LOCALES), false, `/${l}${p}`);
    }
  }
  // Look-alikes are not covered, and member pages stay gated.
  for (const p of ["/libraryx", "/library-admin", "/admin/library", "/profile/library"]) {
    assert.equal(ageGateApplies(`/en${p}`, LOCALES), true, p);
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

test("library exemption is exact: routes, locale boundaries, look-alikes, encoded and malformed paths", () => {
  const open = ["/library", "/library/", "/library/resources", "/library/pathway/P001", "/library/subject/gemara", "/library/S-W1-talmud-bavli-berachos", "/library/W0041-talmud-bavli-berachos"];
  for (const l of LOCALES) for (const p of open) assert.equal(ageGateApplies(`/${l}${p}`, LOCALES), false, `/${l}${p}`);
  const gated = [
    "/libraryx", "/library-admin", "/library.json", "/Library", "/LIBRARY", "/library%20x", "/libraries",
    "/library/a/b/c", "/library/pathway/a/b", "/library/resources/x/y", "/library//x", "/library/./x", "/library/../profile",
    "/library/%2e%2e/profile", "/library/%2E%2E%2Fprofile", "/library/a%2Fb", "/library/a%5Cb", "/library/x%00", "/library/..", "/library/.",
    "/profile/library", "/admin/library", "/browse/library", "/matches/library", "/messages/library", "/profile", "/browse",
  ];
  for (const p of gated) assert.equal(ageGateApplies(`/en${p}`, LOCALES), true, p);
  // Locale boundaries: no locale or an unknown one is left alone (never reaches the screen), and the library under a fake locale is not special.
  assert.equal(ageGateApplies("/library", LOCALES), false);
  assert.equal(ageGateApplies("/xx/library", LOCALES), false);
  assert.equal(ageGateApplies("/enlibrary", LOCALES), false);
  assert.equal(ageGateApplies("/en/en/library", LOCALES), true, "a doubled locale is just an unknown page, still gated");
});
