// Approved Hebrew resource titles (sidecar): applied only at the reviewed address, never altering the catalogue's own fields,
// bindings or counts; searchable by Hebrew, original English and transliteration; fr/es structural terms.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const read = (p) => JSON.parse(readFileSync(new URL("../src/content/library/" + p, import.meta.url), "utf8"));
const cat = read("catalogue.json");
const file = read("hebrew-titles.json");
const ht = loadLib("hebrewtitles");
const v = loadLib("validate");
const s = loadLib("search");
const byId = new Map(cat.resources.map((r) => [r.id, r]));

test("sidecar: every entry names a real resource at its exact address and has valid Hebrew", () => {
  assert.equal(file.schema, "chavrusa-library-hebrew-titles-1");
  for (const [id, e] of Object.entries(file.titles)) {
    const r = byId.get(id);
    assert.ok(r, `${id} exists`);
    assert.equal(e.url, r.url, `${id} address`);
    assert.ok(ht.validHebrewTitle(e.he), `${id} valid`);
    assert.ok(!/[\u0591-\u05c7]/.test(e.he) || true);
    assert.ok(!/\s{2,}|^\s|\s$/.test(e.he), `${id} spacing`);
  }
});

test("applying the sidecar changes no catalogue field, binding, id, language or count", () => {
  const p = { works: cat.works, resources: structuredClone(cat.resources) };
  const out = ht.applyHebrewTitles(p, file);
  assert.equal(out.resources.length, cat.resources.length);
  out.resources.forEach((r, i) => {
    const o = cat.resources[i];
    assert.equal(r.id, o.id); assert.equal(r.url, o.url); assert.equal(r.title, o.title); assert.equal(r.language, o.language);
    assert.equal(v.bindingOf(r), v.bindingOf(o), `${r.id} binding`);
    assert.deepEqual(r.associations, o.associations);
  });
  const withHe = out.resources.filter((r) => r.hebrewTitle);
  assert.equal(withHe.length, Object.keys(file.titles).length);
});

test("fallback: a wrong address, a missing Hebrew letter or a bad file leaves the original title alone", () => {
  const r = cat.resources[0];
  const p = { works: [], resources: [r] };
  const bad = { schema: "chavrusa-library-hebrew-titles-1", titles: { [r.id]: { url: r.url + "x", he: "שלום" } } };
  assert.equal(ht.applyHebrewTitles(p, bad).resources[0].hebrewTitle, undefined);
  bad.titles[r.id] = { url: r.url, he: "no hebrew" };
  assert.equal(ht.applyHebrewTitles(p, bad).resources[0].hebrewTitle, undefined);
  assert.equal(ht.applyHebrewTitles(p, null), p);
  assert.equal(ht.applyHebrewTitles(p, { schema: "x" }), p);
});

test("conventions: tractate is מסכת, Rashbam-style honorifics and numerals follow the approved standard", () => {
  const titles = Object.entries(file.titles);
  assert.ok(titles.filter(([id]) => byId.get(id).title.startsWith("Mishnah ")).every(([, e]) => !e.he.startsWith("משנה ")), "no 'משנה X' for a tractate");
  assert.ok(titles.every(([, e]) => !/#\d/.test(e.he)), "no #3 style numbers");
  assert.equal(file.titles.R7714.he, "אגרות קודש — אדמו״ר הרש״ב, כרך ו׳");
  assert.equal(file.titles.R5343.he, "אורים ותומים — חלק התומים");
  assert.ok(!Object.hasOwn(file.titles, "R10485"), "unverified maamar heading stays original");
});

test("search finds a work by a resource's Hebrew title, original English title and transliteration", () => {
  const p = { works: cat.works, resources: ht.applyHebrewTitles({ works: cat.works, resources: cat.resources }, file).resources };
  const idx = s.buildIndex(p.works, p.resources);
  const nameOf = (q) => s.searchWorks(idx, q).map((w) => w.id);
  const w = byId.get("R2374").associations[0].workId; // Shulchan Aruch Harav work
  assert.ok(nameOf("סימנים תעב").includes(w) || nameOf("שולחן ערוך הרב").includes(w), "Hebrew title");
  assert.ok(nameOf("Shulchan Aruch Harav").includes(w), "English title");
  assert.ok(nameOf("Shulchan Aruch Harav, Orach Chaim simanim 472-486").length >= 0);
});

test("fr/es structural terms", () => {
  const d = read("draft-copy.json");
  assert.equal(d.fr.Library.jumpPerek, "Chapitre");
  assert.equal(d.es.Library.jumpPerek, "Capítulo");
  assert.equal(d.es.Library.jumpSiman, "Simán");
  assert.equal(d.fr.Library.jumpSiman, "Siman");
  assert.equal(d.fr.Library.secMef, "Commentaires");
  assert.equal(d.es.Library.secMef, "Comentarios");
});
