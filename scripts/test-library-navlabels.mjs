// Subject page: the Talmud selector and the Seder/collection navigation must have distinct accessible names.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const { subjectNavLabels } = loadLib("navlabels");
const draft = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
const src = readFileSync(new URL("../src/app/[locale]/library/subject/[slug]/page.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const LOCALES = ["en", "he", "fr", "es"];

function translator(messages) {
  const t = (key) => {
    if (typeof messages[key] !== "string") throw new Error(`missing ${key}`);
    return messages[key];
  };
  t.has = (key) => typeof messages[key] === "string";
  return t;
}

const SUBJECT = { en: "Gemara", he: "גמרא", fr: "Guemara", es: "Guemará" };
// The owner-approved wording must be present in the actual Library copy.
const APPROVED = {
  en: { talmudNav: "Choose a Talmud", collectionsNav: "Browse by Seder or collection" },
  he: { talmudNav: "בחירת תלמוד", collectionsNav: "עיון לפי סדר או אוסף" },
  fr: { talmudNav: "Choisir un Talmud", collectionsNav: "Parcourir par Seder ou par collection" },
  es: { talmudNav: "Elegir un Talmud", collectionsNav: "Explorar por Seder o colección" },
};

for (const locale of LOCALES) {
  test(`${locale}: with the Talmud selector shown, the two landmarks have distinct, non-empty names (current copy)`, () => {
    const t = translator(draft[locale].Library);
    const l = subjectNavLabels(t, SUBJECT[locale], true);
    assert.ok(l.talmud.trim() && l.collections.trim());
    assert.notEqual(l.talmud, l.collections);
  });

  test(`${locale}: the approved keys are read from the actual copy and are distinct`, () => {
    const t = translator(draft[locale].Library);
    const l = subjectNavLabels(t, SUBJECT[locale], true);
    assert.equal(l.talmud, APPROVED[locale].talmudNav);
    assert.equal(l.collections, APPROVED[locale].collectionsNav);
    assert.notEqual(l.talmud, l.collections);
  });

  test(`${locale}: collection-only navigation uses the approved generic label; legacy fallback keeps the subject name`, () => {
    assert.equal(subjectNavLabels(translator(draft[locale].Library), SUBJECT[locale], false).collections, APPROVED[locale].collectionsNav);
    const { talmudNav, collectionsNav, ...legacy } = draft[locale].Library;
    const t = translator(legacy);
    assert.equal(subjectNavLabels(t, SUBJECT[locale], false).collections, SUBJECT[locale]);
    assert.deepEqual(subjectNavLabels(t, SUBJECT[locale], true), { talmud: SUBJECT[locale], collections: legacy.subjectsH });
  });
}

test("all eight owner-approved strings exist in the copy with exact wording", () => {
  for (const locale of LOCALES) {
    assert.equal(draft[locale].Library.talmudNav, APPROVED[locale].talmudNav);
    assert.equal(draft[locale].Library.collectionsNav, APPROVED[locale].collectionsNav);
  }
});

test("the page uses the computed names for both landmarks and no longer repeats the bare subject name", () => {
  assert.ok(src.includes("<nav aria-label={navLabels.talmud}"));
  assert.ok(src.includes("<nav aria-label={navLabels.collections}"));
  assert.ok(!src.includes("<nav aria-label={subject}"));
  assert.ok(src.includes("subjectNavLabels(t, subject, talmud !== null)"));
});
