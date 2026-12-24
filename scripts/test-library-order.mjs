// Permanent rule: canonically ordered Torah content (subjects, Sefarim, Chumash/Nevi'im/Kesuvim, Sedarim, Perakim, Dafim, Simanim)
// reads right to left in every language, through the one constant TORAH_ORDER_DIR. These tests fail if a container is reverted.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const src = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const d = loadLib("direction");

test("the Torah ordering direction is right to left, whatever the language", () => {
  assert.equal(d.TORAH_ORDER_DIR, "rtl");
  for (const l of ["en", "fr", "es", "he"]) assert.equal(d.TORAH_ORDER_DIR, "rtl", l);
});
test("page text direction is right to left in Hebrew only", () => {
  assert.equal(d.pageDir("he"), "rtl");
  for (const l of ["en", "fr", "es"]) assert.equal(d.pageDir(l), "ltr");
});

const must = [
  ["src/app/[locale]/library/page.tsx", [/<ul dir=\{TORAH_ORDER_DIR\} className="mt-3 grid grid-cols-2 gap-2\.5 sm:grid-cols-3 lg:grid-cols-5">/, /<ul dir=\{TORAH_ORDER_DIR\} className="grid grid-cols-2 gap-2 sm:grid-cols-4">/], "subject cards and Featured Sefarim"],
  ["src/app/[locale]/library/subject/[slug]/page.tsx", [/<ul dir=\{TORAH_ORDER_DIR\} className=\{fiveUpRowClass\(g\.works\.length\)\}>/, /dir=\{TORAH_ORDER_DIR\}\s+items=\{navGroups/, /<ul dir=\{TORAH_ORDER_DIR\} className="flex flex-wrap divide-x/], "Sefer tiles and the section bar"],
  ["src/components/library/ChumashEntries.tsx", [/<ul dir=\{TORAH_ORDER_DIR\} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">/], "the five Chumashim"],
  ["src/components/library/ParshiyosIndex.tsx", [/<ul dir=\{TORAH_ORDER_DIR\}/], "Parshiyos"],
  ["src/app/[locale]/library/[work]/page.tsx", [/dir=\{TORAH_ORDER_DIR\} className="mt-2 flex flex-wrap gap-2">\s*\{set\.sections/, /dir=\{TORAH_ORDER_DIR\} className="flex flex-wrap gap-2 pb-2 pt-1" role="group" aria-label=\{t\("jumpPerek"\)\}/, /dir=\{TORAH_ORDER_DIR\} className="mt-3 flex gap-2">\s*\{\(\["a", "b"\]/], "Hilchos / Sedarim chips, Perek chips, Daf a/b"],
  ["src/app/[locale]/library/resources/page.tsx", [/dir=\{TORAH_ORDER_DIR\} className="mt-3 flex flex-wrap items-center gap-2"/], "subject chips"],
];
for (const [file, patterns, what] of must) {
  test(`${what}: ${file} orders by TORAH_ORDER_DIR`, () => {
    const s = src(file);
    assert.match(s, /TORAH_ORDER_DIR\b.*direction"|from "@\/lib\/library\/direction"/);
    for (const p of patterns) assert.match(s, p);
  });
}

test("no canonical container follows the page direction", () => {
  for (const file of ["src/components/library/ChumashEntries.tsx", "src/components/library/ParshiyosIndex.tsx", "src/components/library/SectionNavBar.tsx"]) {
    const s = src(file);
    assert.doesNotMatch(s, /<ul dir=\{locale === "he"/, file);
    assert.doesNotMatch(s, /<ul dir="rtl"/, file + " must use the constant, not a literal");
  }
  assert.doesNotMatch(src("src/app/[locale]/library/subject/[slug]/page.tsx"), /<ul dir=\{locale === "he" \? "rtl" : "ltr"\} className=\{fiveUpRowClass/);
});
test("the section bar takes its direction from its caller, which passes the constant", () => {
  assert.match(src("src/components/library/SectionNavBar.tsx"), /dir: "ltr" \| "rtl"/);
});

test("resource card collections flow right to left too (the text of each card keeps its own direction)", () => {
  assert.match(src("src/app/[locale]/library/[work]/page.tsx"), /<ul dir=\{TORAH_ORDER_DIR\} className=\{`mt-3 \$\{rowsClass\(/);
  assert.match(src("src/app/[locale]/library/resources/page.tsx"), /<ul dir=\{TORAH_ORDER_DIR\} className=\{`mt-3 \$\{rowsClass\(/);
  assert.doesNotMatch(src("src/app/[locale]/library/[work]/page.tsx"), /<ul dir=\{dir\} className=\{`mt-3 \$\{rowsClass\(/);
  assert.match(src("src/components/library/ResultCard.tsx"), /<li dir=\{locale === "he" \? "rtl" : "ltr"\}/);
});

test("a single resource card never renders in a two-column grid at half width (master audit item 9)", () => {
  const g = loadLib("grid");
  assert.ok(!g.rowsClass(1).includes("grid-cols-[repeat(2"));
  assert.ok(g.rowsClass(2).includes("grid-cols-[repeat(2"));
  assert.ok(g.rowsClass(0).includes("grid-cols-[repeat(2"), "an empty list is never shown, so its class doesn't matter, but it must not throw");
});
