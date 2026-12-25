// TL-UX-10: Main Text / Meforshim / Targumim / Additional Learning. Roles are per association. Run: node --test scripts/test-library-roles.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const rl = loadLib("roles");
const wv = loadLib("workview");
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const cat = read("../src/content/library/catalogue.json");
const file = read("../src/content/library/roles.json");
const draft = read("../src/content/library/draft-copy.json");
const res = (id, format, ...associations) => ({ id, url: `https://x.example/${id}`, title: id, provider: "Sefaria", format, language: null, associations, order: 1 });

test("defaults: explicit role wins; commentary link is commentary; text landing / reference is Main Text; everything unknown is Additional Learning", () => {
  const text = { format: "text" }, audio = { format: "audio" };
  assert.equal(rl.roleOf(text, { relationship: "work_landing" }), "main");
  assert.equal(rl.roleOf(text, { relationship: "text_reference" }), "main");
  assert.equal(rl.roleOf(text, { relationship: "text_selection" }), "main");
  assert.equal(rl.roleOf(text, { relationship: "scoped_collection" }), "main");
  assert.equal(rl.roleOf(audio, { relationship: "work_landing" }), "additional", "main text is text");
  assert.equal(rl.roleOf(audio, { relationship: "text_reference" }), "additional");
  assert.equal(rl.roleOf(text, { relationship: "related_material" }), "additional", "related material is never Main Text or Meforshim without a role");
  assert.equal(rl.roleOf(text, { relationship: "lesson_on_reference" }), "additional");
  assert.equal(rl.roleOf(text, { relationship: "discovery" }), "additional");
  assert.equal(rl.roleOf(text, { relationship: "related_material", commentary: { baseWorkId: "W1" } }), "commentary");
  assert.equal(rl.roleOf(text, { relationship: "related_material", role: "targum" }), "targum");
  assert.equal(rl.roleOf(text, { relationship: "text_reference", role: "commentary" }), "commentary", "explicit beats default");
  assert.equal(rl.roleOf(text, { relationship: "related_material", role: "bogus" }), "additional", "an invalid role is ignored, never trusted");
});

test("roles belong to the association: one resource has different roles for different works", () => {
  const r = res("R1", "text", { workId: "W1", relationship: "related_material", role: "commentary" }, { workId: "W2", relationship: "related_material", role: "additional" });
  assert.deepEqual(r.associations.map((a) => rl.roleOf(r, a)), ["commentary", "additional"]);
  const p = { resources: [r] };
  assert.deepEqual(rl.validateRoles(p, { roles: { "R1|W1": "commentary", "R1|W2": "additional" } }), []);
  const applied = rl.applyRoles({ schema: "x", works: [], resources: [res("R1", "text", { workId: "W1", relationship: "related_material" }, { workId: "W2", relationship: "related_material" })] }, { roles: { "R1|W1": "commentary" } });
  assert.deepEqual(applied.resources[0].associations.map((a) => a.role), ["commentary", undefined], "only the keyed association is set");
});

test("validateRoles refuses anything that is not a real association with a compatible role", () => {
  const p = { resources: [res("R1", "text", { workId: "W1", relationship: "related_material" }), res("R2", "text", { workId: "W1", relationship: "text_reference" }), res("R3", "text", { workId: "W1", relationship: "related_material", commentary: { baseWorkId: "W9" } }), res("R4", "text", { workId: "W1", relationship: "text_reference", commentary: { baseWorkId: "W1" } })] };
  assert.deepEqual(rl.validateRoles(p, { roles: { "R1|W1": "commentary", "R1|W1x": "additional" } }).length, 1);
  for (const bad of [null, [], "x", {}, { roles: null }, { roles: [] }, { roles: { "R9|W1": "additional" } }, { roles: { "R1|W2": "additional" } }, { roles: { "R1|W1": "bogus" } }, { roles: { "R1|W1": 5 } },
    { roles: { "R2|W1": "commentary" } }, { roles: { "R2|W1": "targum" } }, { roles: { "R4|W1": "main" } }, { roles: { "bad key": "additional" } }, { roles: { "../R1|W1": "additional" } }, JSON.parse('{"roles":{"__proto__":"additional"}}')]) {
    assert.ok(rl.validateRoles(p, bad).length > 0, JSON.stringify(bad));
  }
  assert.deepEqual(rl.validateRoles(p, { roles: { "R1|W1": "targum", "R2|W1": "additional", "R3|W1": "commentary" } }), []);
  // Main Text on a structured link is allowed only where the commentary is shown on its own work's page (base differs); never when it explains its own work.
  assert.deepEqual(rl.validateRoles(p, { roles: { "R3|W1": "main" } }), []);
});

test("applyRoles is pure and never changes a destination, mapping or count", () => {
  const p = { schema: "chavrusa-library-projection-1", works: cat.works, resources: cat.resources, release: cat.release };
  const before = JSON.stringify(p);
  const out = rl.applyRoles(p, file);
  assert.equal(JSON.stringify(p), before, "input not mutated");
  assert.equal(out.resources.length, cat.resources.length);
  assert.equal(out.works, cat.works);
  for (let i = 0; i < cat.resources.length; i++) {
    const a = cat.resources[i], b = out.resources[i];
    assert.equal(b.id, a.id); assert.equal(b.url, a.url); assert.equal(b.title, a.title); assert.equal(b.order, a.order);
    const noRole = (list) => list.map((x) => { const rest = { ...x }; delete rest.role; return rest; });
    assert.deepEqual(noRole(b.associations), noRole(a.associations));
    for (const x of a.associations) if (x.role) assert.equal(b.associations.find((y) => y.workId === x.workId && y.relationship === x.relationship).role, x.role, "a role stored in the catalogue is kept");
  }
  const keep = rl.applyRoles({ ...p, resources: [{ ...cat.resources[0], associations: [{ ...cat.resources[0].associations[0], role: "targum" }] }] }, { roles: {} });
  assert.equal(keep.resources[0].associations[0].role, "targum", "an existing explicit role is kept");
});

test("the real roles table: valid against the catalogue, association-level, covers every related_material association and the 2 structured links", () => {
  assert.deepEqual(rl.validateRoles(cat, file), []);
  const keys = Object.keys(file.roles);
  assert.equal(keys.length, 4360);
  const count = {};
  for (const v of Object.values(file.roles)) count[v] = (count[v] ?? 0) + 1;
  assert.deepEqual(count, { additional: 474, commentary: 3844, main: 2, targum: 40 });
  for (const r of cat.resources) for (const a of r.associations) {
    if (a.relationship === "related_material" || a.commentary) assert.ok(file.roles[rl.roleKey(r.id, a.workId)], `${r.id}|${a.workId} needs an explicit role`);
  }
  // Rashi-style resources associated with several works get their own role per work.
  const multi = cat.resources.filter((r) => new Set(r.associations.map((a) => a.workId)).size > 1 && r.associations.some((a) => file.roles[rl.roleKey(r.id, a.workId)]));
  assert.ok(multi.length > 0);
  assert.equal(JSON.stringify(Object.keys(file)), JSON.stringify(["_note", "roles", "source"]));
});

test("every association lands in exactly one section on every Sefer page (no card lost or duplicated), with and without a reference", () => {
  const out = rl.applyRoles({ schema: "chavrusa-library-projection-1", works: cat.works, resources: cat.resources }, file);
  let checked = 0;
  const tally = { main: 0, commentary: 0, targum: 0, additional: 0 };
  for (const w of out.works) for (const ref of ["", "1", "1:1", "2a", "3:2"]) {
    const v = wv.buildWorkView(out, w, { ref });
    const sections = rl.splitByRole(v.ranked);
    const flat = sections.flatMap((s) => s.items);
    assert.equal(flat.length, v.ranked.length, `${w.id} ${ref}`);
    assert.deepEqual(new Set(flat.map((i) => i.resource.id + "|" + i.association.workId)).size, flat.length, `${w.id} ${ref} duplicates`);
    assert.deepEqual(sections.map((s) => s.role), ["main", "commentary", "targum", "additional"].filter((r) => sections.some((s) => s.role === r)), "stable order, empty sections omitted");
    if (ref === "") for (const s of sections) tally[s.role] += s.items.length;
    checked++;
  }
  assert.equal(checked, out.works.length * 5);
  assert.equal(tally.commentary + tally.targum + tally.main + tally.additional, out.works.reduce((n, w) => n + wv.buildWorkView(out, w, { ref: "" }).ranked.length, 0));
});

test("a commentary or Targum role never turns into Exact or Partial coverage: relevance is untouched by roles", () => {
  const plain = { schema: "chavrusa-library-projection-1", works: cat.works, resources: cat.resources };
  const out = rl.applyRoles(plain, file);
  const bereishis = cat.works.find((w) => w.id === "W0001");
  for (const ref of ["", "1", "1:1", "6:5"]) {
    const a = wv.buildWorkView(plain, bereishis, { ref }), b = wv.buildWorkView(out, bereishis, { ref });
    assert.deepEqual(b.ranked.map((i) => [i.resource.id, i.relevance]), a.ranked.map((i) => [i.resource.id, i.relevance]));
    assert.deepEqual(b.formatCounts, a.formatCounts);
  }
  const v = wv.buildWorkView(out, bereishis, { ref: "1:1" });
  for (const i of v.byRelevance.exact.concat(v.byRelevance.partial)) assert.notEqual(rl.roleOf(i.resource, i.association), "commentary", `${i.resource.id}`);
});

test("Bereishis on the real catalogue: Main Text, 56 Meforshim and Targumim are separated; nothing else is lost", () => {
  const out = rl.applyRoles({ schema: "chavrusa-library-projection-1", works: cat.works, resources: cat.resources }, file);
  const w = cat.works.find((x) => x.id === "W0001");
  const v = wv.buildWorkView(out, w, { ref: "" });
  const s = Object.fromEntries(rl.splitByRole(v.ranked).map((x) => [x.role, x.items.length]));
  assert.ok(s.main >= 4 && s.commentary >= 50 && s.targum >= 1, JSON.stringify(s));
  assert.equal(Object.values(s).reduce((a, b) => a + b, 0), v.ranked.length);
});

test("approved wording: the four section headings in all four locales, and no section descriptions", () => {
  const H = { en: ["Main Text", "Meforshim", "Targumim", "Additional Resources"], he: ["גוף הספר", "מפרשים", "תרגומים", "מקורות נוספים"], fr: ["Texte principal", "Commentaires", "Targoumim", "Ressources complémentaires"], es: ["Texto principal", "Comentarios", "Targumim", "Recursos adicionales"] };
  for (const l of Object.keys(H)) {
    assert.deepEqual(["secMain", "secMef", "secTar", "secAdd"].map((k) => draft[l].Library[k]), H[l], l);
    assert.ok(!Object.keys(draft[l].Library).some((k) => /^sec(Main|Mef|Tar|Add)D$/.test(k) || k === "secMore" || k === "secNav"), `${l}: no descriptions or extra section copy`);
  }
  assert.deepEqual(Object.values(rl.ROLE_HEADING), ["secMain", "secMef", "secTar", "secAdd"]);
});
