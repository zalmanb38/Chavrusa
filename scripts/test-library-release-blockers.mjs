// Release blockers after the combined TL-UX-10/11 review. Run: node --test scripts/test-library-release-blockers.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const rl = loadLib("roles");
const wv = loadLib("workview");
const sec = loadLib("sections");
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const cat = read("../src/content/library/catalogue.json");
const file = read("../src/content/library/roles.json");
const structures = read("../src/content/library/structures.json");
const W = Object.fromEntries(cat.works.map((w) => [w.id, w]));
const applied = rl.applyRoles(cat, file);
const view = (workId, ref, proj = applied) => wv.buildWorkView(proj, proj.works.find((w) => w.id === workId), { ref }, structures);
const ids = (items) => items.map((i) => i.resource.id);

test("Rambam's Pirush Hamishnayos: Main Text on its own Sefer page, Meforshim in its Mishnah context", () => {
  const r = cat.resources.find((x) => x.id === "R0346");
  const a = r.associations[0];
  assert.equal(a.workId, "W0189");
  assert.equal(a.commentary.baseWorkId, "W0040");
  assert.equal(rl.roleOf(r, a, "W0189"), "main", "own page");
  assert.equal(rl.roleOf(r, a, "W0040"), "commentary", "Mishnah context");
  assert.equal(rl.roleOf(r, a), "commentary", "context unknown stays Meforshim");
  // every structured commentary link of W0189 behaves the same way, and the Rambam work page lists them under Main Text
  const own = cat.resources.filter((x) => x.associations.some((y) => y.workId === "W0189" && y.commentary));
  assert.ok(own.length > 0);
  const v = view("W0189");
  const s = rl.splitByRole(v.ranked, "W0189");
  const main = s.find((x) => x.role === "main");
  assert.ok(main, "Main Text exists on the Rambam page");
  for (const x of own) assert.ok(ids(main.items).includes(x.id) || !ids(v.ranked).includes(x.id), x.id);
  assert.ok(!s.some((x) => x.role === "commentary" && x.items.some((i) => i.association.commentary && i.association.workId === "W0189")), "none of it is Meforshim on its own page");
});

test("the Mishnah page still lists Rambam as Meforshim (structured), never Main Text", () => {
  const v = view("W0040", "1:1");
  const rambam = v.mefarshim.filter((m) => m.resource.id === "R0346");
  assert.equal(rambam.length, 1);
  const s = sec.buildSections({ ranked: v.ranked, mefarshim: v.mefarshim, commentaries: v.commentaries, viewedWorkId: "W0040", order: (x) => [...x], covers: () => "", relation: () => "", directLink: v.derived !== null });
  const holders = s.filter((x) => x.entries.some((e) => e.item.resource.id === "R0346")).map((x) => x.role);
  assert.deepEqual(holders, ["commentary"]);
});

test("withdrawing any single resource (even one with a role) cannot fail the roles layer or change anything else", () => {
  const all = new Set(); // every id, one at a time (sampled on all role holders)
  for (const key of Object.keys(file.roles)) all.add(key.split("|")[0]);
  for (const id of [...all].filter((x, n) => n % 9 === 0 || x === "R0346")) {
    const w = new Set([id]);
    const { roles, problems } = rl.usableRoles(cat, w, file);
    assert.deepEqual(problems, [], `withdrawing ${id}`);
    assert.equal(Object.keys(roles).length, Object.keys(file.roles).filter((k) => k.split("|")[0] !== id).length);
  }
  // the old strict check would have refused: roles against a projection missing the resource
  const missing = { resources: cat.resources.filter((r) => r.id !== "R0346") };
  assert.ok(rl.validateRoles(missing, file).length > 0, "validateRoles is the strict release check, so the loader must not use it after withdrawals");
});

test("a faulty sidecar degrades to defaults instead of throwing; bad keys are reported and dropped", () => {
  const bad = { roles: { "R0346|W0189": "main", "NOPE|W0001": "commentary", "R0001|W0001": "bogus", "!!": "main" } };
  const { roles, problems } = rl.usableRoles(cat, new Set(), bad);
  assert.deepEqual(Object.keys(roles), ["R0346|W0189"]);
  assert.equal(problems.length, 3);
  for (const garbage of [null, undefined, 5, "x", [], { roles: [] }]) assert.doesNotThrow(() => rl.usableRoles(cat, new Set(), garbage));
});

test("sidecar integrity: valid against the catalogue, no ambiguous association pairs, every association has exactly one role", () => {
  assert.deepEqual(rl.validateRoles(cat, file), []);
  assert.deepEqual(rl.duplicateAssociationKeys(cat), []);
  const dup = { resources: [cat.resources[0], { ...cat.resources[0] }] };
  assert.ok(rl.duplicateAssociationKeys(dup).length > 0);
  // an ambiguous pair (same resource AND work twice, whether as two resource objects or two associations of one resource) is never usable
  const r0 = cat.resources[0], k0 = rl.roleKey(r0.id, r0.associations[0].workId);
  assert.deepEqual(rl.duplicateAssociationKeys(dup), [k0]);
  const twice = { resources: [{ ...r0, associations: [r0.associations[0], { ...r0.associations[0] }] }] };
  assert.deepEqual(rl.duplicateAssociationKeys(twice), [k0]);
  for (const d of [dup, twice]) {
    const asRole = { roles: { [k0]: "additional" } };
    assert.ok(rl.validateRoles(d, asRole).some((e) => /ambiguous/.test(e)), "strict check names the ambiguity");
    const u = rl.usableRoles(d, new Set(), asRole);
    assert.deepEqual(u.roles, {}, "the ambiguous key is not used");
    assert.ok(u.problems.some((e) => /ambiguous/.test(e)));
    assert.deepEqual(rl.validateRoles(d, { roles: {} }), [], "an empty table has nothing ambiguous to refuse");
  }
  assert.deepEqual(rl.duplicateAssociationKeys({ resources: [r0] }), [], "a single association is not a duplicate");
  for (const [k, role] of Object.entries(file.roles)) assert.ok(rl.ROLES.includes(role), k);
  assert.ok(Object.keys(file.roles).every((k) => k in file.source), "every role has a recorded source");
});

test("association deduplication: each stored card appears once per page across all sections, for every work and several references", () => {
  const sample = cat.works.filter((w) => ["W0001", "W0002", "W0040", "W0189", "W0042"].includes(w.id) || w.order % 23 === 0);
  for (const w of sample) for (const ref of [undefined, "1", "1:1", "2:3"]) {
    const v = view(w.id, ref);
    const s = sec.buildSections({ ranked: v.ranked, mefarshim: v.mefarshim, commentaries: v.commentaries, viewedWorkId: w.id, order: (x) => [...x], covers: () => "", relation: () => "", directLink: v.derived !== null });
    const seen = s.flatMap((x) => x.entries.map((e) => e.item.resource.id));
    assert.equal(new Set(seen).size, seen.length, `${w.id} ${ref ?? ""}: a resource is listed twice`);
  }
});

test("catalogue counts are preserved: roles and sections never change resources, works, associations or relevance", () => {
  assert.equal(cat.resources.length, 2482);
  assert.equal(cat.works.length, 258 + 0);
  assert.equal(applied.resources.length, cat.resources.length);
  assert.equal(applied.works.length, cat.works.length);
  const assoc = (p) => p.resources.reduce((n, r) => n + r.associations.length, 0);
  assert.equal(assoc(applied), assoc(cat));
  for (const [id, ref] of [["W0001", "1"], ["W0001", "6:5"], ["W0040", "1:1"], ["W0189", undefined]]) {
    const a = wv.buildWorkView(cat, W[id], { ref }, structures), b = view(id, ref);
    assert.deepEqual(b.byRelevance.exact.map((i) => i.resource.id), a.byRelevance.exact.map((i) => i.resource.id));
    assert.deepEqual(b.byRelevance.partial.map((i) => i.resource.id), a.byRelevance.partial.map((i) => i.resource.id));
    assert.deepEqual(b.byRelevance.related.map((i) => i.resource.id), a.byRelevance.related.map((i) => i.resource.id));
  }
});

const SYN = { schema: "chavrusa-library-structures-1", provider: "Sefaria", works: { W9001: { slug: "Genesis", kind: "chapter-verse", chapters: [31, 25] } } };
test("Direct link suppression: only an eligible exact primary-text card of the same provider hides it, never a commentary", () => {
  const work = { id: "W9001", title: "Synthetic", hebrewTitle: null, category: "Tanach", collection: null, author: null, scheme: "numeric", aliases: [], order: 1 };
  const landing = { id: "R9000", url: "https://www.sefaria.org/Genesis", title: "Landing", provider: "Sefaria", format: "text", language: null, associations: [{ workId: "W9001", relationship: "work_landing", referenceLabel: "x", scope: { scheme: "unparsed" } }], order: 1 };
  const mk = (id, extra, url) => ({ id, url: url ?? `https://www.sefaria.org/${id}`, title: id, provider: "Sefaria", format: "text", language: null, order: 2, associations: [{ workId: "W9001", relationship: "text_reference", referenceLabel: "1:1", scope: { scheme: "numeric", from: [1, 1], to: [1, 1] }, ...extra }] });
  const run = (resources, role) => {
    const proj = { schema: "chavrusa-library-projection-1", works: [work], resources: [landing, ...resources] };
    const p = role ? rl.applyRoles(proj, { roles: role }) : proj;
    return wv.buildWorkView(p, work, { ref: "1:1" }, SYN).derived;
  };
  assert.ok(run([]), "no stored card: Direct link shown");
  assert.equal(run([mk("R9001", {})]), null, "a stored plain exact Sefaria primary text suppresses it");
  const com = { commentary: { baseWorkId: "W9001", commentator: "Rashi", baseScope: { scheme: "numeric", from: [1, 1], to: [1, 1] } } };
  assert.ok(run([mk("R9002", com)]), "a structured commentary never suppresses it");
  assert.ok(run([mk("R9003", { role: "commentary" })]), "an explicit commentary role never suppresses it");
  assert.ok(run([mk("R9005", {})], { "R9005|W9001": "additional" }), "an Additional Learning card never suppresses it");
  // same URL as the Direct link but an ineligible card (commentary) must not suppress either
  assert.ok(run([mk("R9006", com, "https://www.sefaria.org/Genesis.1.1")]), "same-URL commentary does not suppress");
  assert.equal(run([mk("R9007", {}, "https://www.sefaria.org/Genesis.1.1")]), null, "same-URL eligible primary text does");
});

test("withdrawing one released resource never fails release validation; a stray manifest entry still does", () => {
  const val = loadLib("validate"), wd = loadLib("withdraw");
  const withdrawn = new Set(["R0346", "R0289"]);
  const p = wd.applyWithdrawals(cat, withdrawn);
  assert.equal(p.resources.length, cat.resources.length - 2);
  assert.deepEqual(val.validateProjection(p, { withdrawnIds: withdrawn, requireRelease: true }), []);
  // no withdrawal listed: a manifest entry with no resource is still refused (fail closed)
  assert.ok(val.validateProjection(p, { requireRelease: true }).some((e) => /not in the projection/.test(e)));
  // a withdrawn resource that reappears in the projection is still refused
  assert.ok(val.validateProjection(cat, { withdrawnIds: withdrawn, requireRelease: true }).some((e) => /was withdrawn/.test(e)));
});

test("a partial stored primary-text card never suppresses the exact Direct link, even at the same URL (positive and negative)", () => {
  const work = { id: "W9001", title: "Synthetic", hebrewTitle: null, category: "Tanach", collection: null, author: null, scheme: "numeric", aliases: [], order: 1 };
  const landing = { id: "R9000", url: "https://www.sefaria.org/Genesis", title: "Landing", provider: "Sefaria", format: "text", language: null, associations: [{ workId: "W9001", relationship: "work_landing", referenceLabel: "x", scope: { scheme: "unparsed" } }], order: 1 };
  const card = (id, from, to, url, extra = {}) => ({ id, url, title: id, provider: "Sefaria", format: "text", language: null, order: 2, associations: [{ workId: "W9001", relationship: "text_reference", referenceLabel: id, scope: { scheme: "numeric", from, to }, ...extra }] });
  const run = (resources, ref) => wv.buildWorkView({ schema: "chavrusa-library-projection-1", works: [work], resources: [landing, ...resources] }, work, { ref }, SYN);
  const URL11 = "https://www.sefaria.org/Genesis.1.1";
  const partial = card("R9101", [1, 1], [1, 5], URL11);
  const v = run([partial], "1:1");
  assert.equal(v.byRelevance.partial.length, 1, "fixture really is Partial");
  assert.equal(v.byRelevance.exact.length, 0);
  assert.ok(v.derived, "NEGATIVE: partial card at the same URL does not suppress the exact Direct link");
  assert.equal(v.derived.resource.url, URL11);
  // POSITIVE: an exact eligible card does
  const exact = run([card("R9102", [1, 1], [1, 1], URL11)], "1:1");
  assert.equal(exact.byRelevance.exact.length, 1);
  assert.equal(exact.derived, null);
  // a partial card plus an exact one: still suppressed by the exact one only
  assert.equal(run([partial, card("R9102", [1, 1], [1, 1], "https://www.sefaria.org/other")], "1:1").derived, null);
});

test("an explicit Main Text role never bypasses format and relationship: audio and unrelated resources are not promoted to the exact chapter or hide the Direct link", () => {
  const work = { id: "W9001", title: "Synthetic", hebrewTitle: null, category: "Tanach", collection: null, author: null, scheme: "numeric", aliases: [], order: 1 };
  const landing = { id: "R9000", url: "https://www.sefaria.org/Genesis", title: "Landing", provider: "Sefaria", format: "text", language: null, associations: [{ workId: "W9001", relationship: "work_landing", referenceLabel: "x", scope: { scheme: "unparsed" } }], order: 1 };
  const whole = { scheme: "numeric", from: [1, 1], to: [1, 31] };
  const mk = (id, format, relationship, extra = {}) => ({ id, url: `https://www.sefaria.org/${id}`, title: id, provider: "Sefaria", format, language: null, order: 2, associations: [{ workId: "W9001", relationship, referenceLabel: id, scope: whole, role: "main", ...extra }] });
  const run = (resources, ref) => wv.buildWorkView({ schema: "chavrusa-library-projection-1", works: [work], resources: [landing, ...resources] }, work, { ref }, SYN);
  // POSITIVE control: plain text, text_reference, explicit main -> promoted, and it satisfies the Direct link for that chapter
  const good = run([mk("R9201", "text", "text_reference")], "1");
  assert.deepEqual(good.byRelevance.exact.map((i) => i.resource.id), ["R9201"]);
  assert.equal(good.derived, null);
  // NEGATIVE: every ineligible shape keeps Partial/Related and the Direct link stays
  for (const [id, format, rel] of [["R9202", "audio", "text_reference"], ["R9203", "video", "text_selection"], ["R9204", "text", "related_material"], ["R9205", "text", "lesson_on_reference"], ["R9206", "audio", "related_material"], ["R9207", "text", "discovery"]]) {
    const v = run([mk(id, format, rel)], "1");
    assert.ok(!v.byRelevance.exact.some((i) => i.resource.id === id), `${id} (${format}/${rel}) must not become exact`);
    assert.ok(v.derived, `${id} (${format}/${rel}) must not hide the Direct link`);
  }
  // and the same through the exact-verse path: an exact audio card with an explicit main role does not hide the Direct link
  const exactAudio = { ...mk("R9208", "audio", "text_reference"), associations: [{ workId: "W9001", relationship: "text_reference", referenceLabel: "x", scope: { scheme: "numeric", from: [1, 1], to: [1, 1] }, role: "main" }] };
  assert.ok(run([exactAudio], "1:1").derived, "exact audio card with explicit main role");
});

test("editorial flags resolved by evidence, not promotion: every Rambam-on-Mishnah resource is Meforshim on its Mishnah and Main Text on Pirush Hamishnayos; Minei Targuma stays Meforshim", () => {
  const rm = cat.resources.filter((r) => /Rambam on Mishnah|Mishnah Commentary of Rambam/i.test(r.title));
  assert.equal(rm.length, 63);
  for (const r of rm) {
    for (const a of r.associations) {
      const own = a.workId === "W0189";
      const role = rl.roleOf(r, { ...a, role: file.roles[rl.roleKey(r.id, a.workId)] }, a.workId);
      assert.equal(role, own ? "main" : "commentary", `${r.id}|${a.workId}`);
    }
  }
  for (const w of ["W0001", "W0002", "W0003", "W0004", "W0005"]) assert.equal(file.roles[rl.roleKey("R3039", w)], "commentary", "Sefaria files Minei Targuma on Torah as a Commentary (Acharonim on Tanakh), not a Targum");
  const count = {};
  for (const v of Object.values(file.roles)) count[v] = (count[v] ?? 0) + 1;
  assert.deepEqual(count, { additional: 17, commentary: 2029, main: 1, targum: 40 }, "no blanket promotion: the sidecar is unchanged");
});
