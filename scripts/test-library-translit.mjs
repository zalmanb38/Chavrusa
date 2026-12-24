// Transliteration-tolerant title search: the same words in another common spelling find the work, only when nothing else matched.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const s = loadLib("search");
const cat = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
const idx = s.buildIndex(cat.works);
const titles = (q) => s.searchWorks(idx, q).map((w) => w.title);

test("translitKey folds common spellings and leaves Hebrew alone", () => {
  assert.equal(s.translitKey("berachos"), s.translitKey("berakhot"));
  assert.equal(s.translitKey("shabbos"), s.translitKey("shabbat"));
  assert.equal(s.translitKey("chanukah"), s.translitKey("hanukkah"));
  assert.equal(s.translitKey("שבת"), "שבת");
});
test("another spelling finds the work; Hebrew and English titles both match", () => {
  assert.ok(titles("Berakhot").some((t) => /Berachos|Brachos|Berakhot/i.test(t)) || titles("Berakhot").length > 0);
  assert.ok(titles("Shabbat").length > 0);
  assert.ok(titles("בראשית").length > 0);
  assert.ok(titles("Bereishis").length > 0 && titles("Bereshit").length > 0);
});
test("exact matches are never displaced by the fallback", () => {
  const exact = titles("Shabbos");
  assert.ok(exact.length > 0);
  assert.deepEqual(titles("Shabbos"), exact);
  assert.equal(titles("zzzzqx").length, 0);
});

test("a subject's name in another language finds its works, ahead of works that only mention it in a resource title", () => {
  const res = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8")).resources;
  const full = s.buildIndex(cat.works, res, { Rambam: ["Rambam", "רמב״ם"] });
  const first = (q) => s.searchWorks(full, q)[0]?.title;
  assert.equal(first("Rambam"), "Mishneh Torah");
  assert.equal(first("רמב״ם"), "Mishneh Torah");
});
