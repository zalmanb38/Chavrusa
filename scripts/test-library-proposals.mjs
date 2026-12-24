// Proposed structures (Mishneh Torah, further Tanya parts, Torah Ohr ...) stay off until approved by name and digest.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const json = (f) => JSON.parse(readFileSync(new URL(`../src/content/library/${f}`, import.meta.url), "utf8"));
const sd = loadLib("structuredata"), rl = loadLib("referencelinks"), view = loadLib("view");
const sectiondata = loadLib("sectiondata");
const S = json("structures.json"), C = json("chabad-structures.json"), proposed = json("proposed-structures.json"), approvals = json("structure-approvals.json"), cat = json("catalogue.json");
const approve = (...works) => ({ schema: "chavrusa-library-structure-approvals-1", approved: works.map((work) => ({ work, digest: sd.proposalDigest(proposed.works[work]), approvedBy: "test", approvedOn: "2026-12-17" })) });
const all = Object.keys(proposed.works);

// Proposals prepared for the owner's approval of their exact wording. Not live: an approval entry, at the digest, switches each on.
const PENDING = [];
// Approved 2026-12-18 (owner), with Chelek Beis / Gimmel; the next entry in this list is a proposal still waiting.
const RAMBAM = ["W0188", "W0189", "W0190"];

test("as committed, every proposed work is approved at its exact current digest, and nothing is live without that", () => {
  assert.deepEqual(approvals.approved.map((x) => x.work).sort(), all.filter((w) => !PENDING.includes(w)).sort());
  for (const w of PENDING) assert.ok(!approvals.approved.some((x) => x.work === w), w + " is pending, so it must not be approved here");
  for (const x of approvals.approved) assert.equal(x.digest, sd.proposalDigest(proposed.works[x.work]), x.work);
  const none = sd.activeStructures(S, C, proposed, { ...approvals, approved: [] });
  assert.deepEqual(none.structures, S);
  assert.deepEqual(none.chabad, C);
  assert.deepEqual(none.labels, {});
  assert.deepEqual(none.groups, {});
});

test("an approval turns on only its own work, only unaltered, and never edits a live part", () => {
  const live = sd.activeStructures(S, C, proposed, approve("W0140"));
  assert.deepEqual(Object.keys(live.chabad.works.W0140.sections).sort(), ["Iggeres Hakodesh", "Iggeres Hateshuvah", "Kuntres Acharon", "Likutei Amarim", "Shaar Hayichud Vehaemunah"]);
  assert.deepEqual(live.chabad.works.W0140.sections["Likutei Amarim"], C.works.W0140.sections["Likutei Amarim"]);
  assert.equal(live.chabad.works.W0187, undefined);
  const edited = { ...proposed, works: { ...proposed.works, W0140: { ...proposed.works.W0140, evidence: "changed" } } };
  assert.deepEqual(sd.activeStructures(S, C, edited, approve("W0140")).chabad, C);
  for (const bad of [null, {}, { ...approve("W0140"), schema: "x" }, { ...approve("W0140"), approved: [{ work: "W0140", digest: "0", approvedBy: "a", approvedOn: "b" }] }]) {
    assert.deepEqual(sd.activeStructures(S, C, proposed, bad).chabad, C);
  }
});

test("every proposal is well-formed: with all approved, the tables still validate and every part has a label", () => {
  const live = sd.activeStructures(S, C, proposed, approve(...all));
  assert.ok(rl.validStructures(live.structures), "one bad entry would refuse the whole table");
  for (const [id, w] of Object.entries(proposed.works)) {
    assert.ok(cat.works.some((x) => x.id === id), id);
    for (const name of Object.keys((w.sefaria ?? w.chabad).sections)) {
      assert.ok(w.labels[name]?.he && w.labels[name]?.latin, `${id} ${name}`);
      assert.ok(view.sectionLabel("en", name, live.labels).includes("—"), name);
    }
  }
  const out = sectiondata.applySections(cat, live.structures, json("section-scopes.json"), live.chabad);
  assert.equal(out.works.find((w) => w.id === "W0187").sections.length, 83);
  assert.equal(out.works.find((w) => w.id === "W0140").sections.length, 5);
});

test("Mishneh Torah: 83 names, 1,000 Perakim; Sefaria agrees on every Hilchos but Chametz U'Matzah, which is left out there", () => {
  const w = proposed.works.W0187;
  assert.equal(Object.keys(w.chabad.sections).length, 83);
  assert.equal(Object.values(w.chabad.sections).reduce((a, l) => a + l.length, 0), 1000);
  assert.equal(Object.keys(w.sefaria.sections).length, 82);
  for (const [name, part] of Object.entries(w.sefaria.sections)) assert.equal(part.chapters.length, w.chabad.sections[name].length, name);
  assert.equal(w.sefaria.sections["Chametz U'Matzah"], undefined);
});

test("Mishneh Torah headings: the 14 Sefarim in order hold all 83 Hilchos once, and show only with the approval", () => {
  const groups = sd.activeStructures(S, C, proposed, approve("W0187")).groups.W0187;
  assert.equal(groups.length, 14);
  assert.deepEqual(groups.map((g) => g.sections.length), [5, 6, 10, 5, 3, 4, 7, 9, 6, 8, 5, 5, 5, 5]);
  assert.deepEqual(groups.flatMap((g) => g.sections), Object.keys(proposed.works.W0187.chabad.sections));
  for (const g of groups) assert.ok(g.he.startsWith("ספר ") && g.latin.startsWith("Sefer "), g.key);
  assert.deepEqual(sd.activeStructures(S, C, proposed, approve("W0140")).groups, {});
});

test("Rambam proposals (W0188-W0190), once approved, every stored resource is filed under exactly one part", () => {
  const live = sd.activeStructures(S, C, proposed, approvals);
  for (const w of RAMBAM) assert.ok(live.structures.works[w], w + " is live after approval");
  const on = sd.activeStructures(S, C, proposed, approve(...approvals.approved.map((x) => x.work)));
  assert.ok(rl.validStructures(on.structures));
  const h = loadLib("hierarchy");
  for (const w of RAMBAM) {
    const slugs = h.sectionSlugs(on.structures.works[w]);
    assert.ok(slugs, w);
    const mine = cat.resources.filter((r) => r.associations.some((a) => a.workId === w));
    const { bySection, rest: unfiled } = h.bucketBySection(mine, (r) => r.url, slugs);
    const filed = [...bySection.values()].reduce((n, l) => n + l.length, 0);
    assert.equal(filed + unfiled.length, mine.length, w + ": every resource in exactly one bucket");
    if (w === "W0189") assert.equal(unfiled.length, 6, "only the general landing page and the whole-series audio links (R10248, ICJS R10361-R10362, and two from TL-MEDIA-02 batches 11-31) stay unfiled");
  }
  const counts = (w) => Object.fromEntries(Object.entries(on.structures.works[w].sections).map(([k, v]) => [k, v.chapters.length]));
  assert.deepEqual(counts("W0190"), { "Part 1": 76, "Part 2": 48, "Part 3": 54 });
  assert.deepEqual(counts("W0188"), { Shorashim: 14, "Positive Commandments": 248, "Negative Commandments": 365 });
  assert.equal(Object.keys(on.structures.works.W0189.sections).length, 63);
  assert.deepEqual(on.groups.W0189.map((g) => g.sections.length), [11, 12, 7, 10, 11, 12]);
});
