// NAV-01: the FAQ link in the header (desktop bar and narrow menu, signed in and signed out) and the footer.
// Run with node --test scripts/test-nav-faq.mjs. Source and message level checks for the FAQ link in the header (bar and Menu, signed in and out) and the footer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const nav = read("src/components/NavBar.tsx");
const footer = read("src/components/Footer.tsx");
const faq = read("src/components/HomeFaq.tsx");
const messages = Object.fromEntries(["en", "he", "fr", "es"].map((l) => [l, JSON.parse(read(`messages/${l}.json`))]));

const APPROVED = { en: "FAQ", he: "שאלות נפוצות", fr: "FAQ", es: "Preguntas frecuentes" };

test("approved wording: Nav.faq and Footer.faq are exactly the approved labels in all four languages", () => {
  for (const [l, text] of Object.entries(APPROVED)) {
    assert.equal(messages[l].Nav.faq, text, l + " Nav.faq");
    assert.equal(messages[l].Footer.faq, text, l + " Footer.faq");
  }
});

test("the header FAQ link is in BOTH the signed-in and the signed-out lists, which feed both the bar and the narrow menu", () => {
  // NavBar prepares the words; SessionNav picks the list for who is signed in.
  const session = read("src/components/SessionNav.tsx");
  const split = nav.indexOf("const anonLinks");
  const signedOut = nav.slice(split, nav.indexOf("<header"));
  const signedIn = nav.slice(nav.indexOf("memberTail={["));
  for (const [name, part] of [["signed in", signedIn], ["signed out", signedOut]]) {
    assert.equal((part.match(/href: "\/#faq", label: t\("faq"\)/g) ?? []).length, 1, name);
  }
  assert.match(session, /memberTail/);
  assert.match(session, /: anonLinks/);
  assert.equal((session.match(/renderLinks\(/g) ?? []).length >= 2, true, "the same list is rendered for the bar and for the menu");
  assert.match(session, /renderLinks\(\)/); assert.match(session, /renderLinks\("menu"\)/);
});

test("the footer links to the same locale-aware anchor with its own label", () => {
  assert.match(footer, /<Link href="\/#faq"[^>]*>\s*\{t\("faq"\)\}/);
});

test("the anchor target exists exactly once, is labelled, and clears the sticky header", () => {
  assert.equal((faq.match(/id="faq"/g) ?? []).length, 1);
  assert.match(faq, /aria-labelledby="faq-title"/);
  assert.match(faq, /scroll-mt-24/);
  assert.match(nav, /sticky top-0/);
});

test("links go through the locale-aware Link (no hard-coded locale, no plain anchor)", () => {
  assert.doesNotMatch(nav + footer, /href="\/(en|he|fr|es)\//);
  assert.match(footer, /import \{ Link \} from "@\/i18n\/navigation"/);
});

test("message key parity: every locale has the same Nav and Footer keys", () => {
  for (const ns of ["Nav", "Footer"]) {
    const base = Object.keys(messages.en[ns]).sort().join();
    for (const l of ["he", "fr", "es"]) assert.equal(Object.keys(messages[l][ns]).sort().join(), base, `${l} ${ns}`);
  }
});
