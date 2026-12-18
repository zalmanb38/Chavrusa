// Mishneh Torah navigation: every approved resource is filed in exactly one place, lists are bounded, nothing is lost.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const h = loadLib("hierarchy");
const read = (p) => JSON.parse(readFileSync(new URL("../src/content/library/" + p, import.meta.url), "utf8"));
const entry = read("proposed-structures.json").works.W0187.sefaria;
const slugs = h.sectionSlugs(entry);
const urls = read("catalogue.json").resources.filter((r) => r.associations.some((a) => a.workId === "W0187")).map((r) => ({ id: r.id, url: r.url }));

test("every Hilchos of the Rambam is known", () => assert.equal(slugs.list.length, 82));
test("each resource is in exactly one bucket, so none is lost", () => {
  const { bySection, rest } = h.bucketBySection(urls, (r) => r.url, slugs);
  const all = [...[...bySection.values()].flat(), ...rest];
  assert.equal(all.length, urls.length);
  assert.equal(new Set(all.map((r) => r.id)).size, urls.length);
});
test("a Hilchos matches only at a boundary", () => {
  assert.equal(h.sectionOfUrl("https://www.sefaria.org/Mishneh_Torah,_Blessings", slugs), "Berachot");
  assert.equal(h.sectionOfUrl("https://www.sefaria.org/Mishneh_Torah,_Blessingsandmore", slugs), null);
});
test("bounded lists report what remains", () => {
  const b = h.bounded([1, 2, 3, 4, 5], 2, 2);
  assert.deepEqual(b.shown, [1, 2, 3, 4]);
  assert.equal(b.remaining, 1);
  assert.deepEqual(h.bounded([1], 20, 0).shown, [1]);
});
