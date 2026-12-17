// TL-UX-10: Main Text / Meforshim / Targumim / Additional Learning.
// Run with node --test scripts/test-library-roles.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const roles = loadLib("roles");
const val = loadLib("validate");
const wv = loadLib("workview");
const cat = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
const draft = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
const clone = (x) => JSON.parse(JSON.stringify(x));
const A = (relationship, extra = {}) => ({ workId: "W1", relationship, ...extra });
const text = { format: "text" }, audio = { format: "audio" };

test("derived roles: the text itself is Main Text, lessons are Additional Learning, and nothing unverified becomes Meforshim", () => {
  assert.equal(roles.roleOf(text, A("work_landing")), "main");
  assert.equal(roles.roleOf(audio, A("work_landing")), "main");
  assert.equal(roles.roleOf(text, A("text_reference")), "main");
  assert.equal(roles.roleOf(text, A("scoped_collection")), "main");
  assert.equal(roles.roleOf(audio, A("scoped_collection")), "additional");
  assert.equal(roles.roleOf(audio, A("lesson_on_reference")), "additional");
  assert.equal(roles.roleOf(text, A("related_series")), "additional");
  assert.equal(roles.roleOf(text, A("related_material")), "additional", "no role stored: never guessed to be commentary");
  assert.equal(roles.roleOf(text, A("discovery")), "additional");
});

test("a stored role or a structured commentary link places a resource in Meforshim or Targumim", () => {
  assert.equal(roles.roleOf(text, A("related_material", { role: "commentary" })), "commentary");
  assert.equal(roles.roleOf(text, A("related_material", { role: "targum" })), "targum");
  assert.equal(roles.roleOf(text, A("text_reference", { commentary: { baseWorkId: "W1" } })), "commentary");
});

test("roles are contextual: the same resource is commentary on a Mishnah and primary text on its own Sefer", () => {
  const r = { format: "text", associations: [{ workId: "MISHNAH", relationship: "related_material", role: "commentary" }, { workId: "RAMBAM-PIRUSH", relationship: "scoped_collection" }] };
  assert.equal(roles.roleOf(r, r.associations[0]), "commentary");
  assert.equal(roles.roleOf(r, r.associations[1]), "main");
});

test("sections keep the fixed order, omit empty ones and never lose or duplicate an item", () => {
  const items = [
    { id: 1, resource: audio, association: A("lesson_on_reference") },
    { id: 2, resource: text, association: A("related_material", { role: "targum" }) },
    { id: 3, resource: text, association: A("work_landing") },
    { id: 4, resource: text, association: A("related_material", { role: "commentary" }) },
    { id: 5, resource: text, association: A("related_material", { role: "commentary" }) },
  ];
  const out = roles.splitByRole(items);
  assert.deepEqual(out.map((s) => s.role), ["main", "commentary", "targum", "additional"]);
  assert.deepEqual(out.flatMap((s) => s.items.map((i) => i.id)).sort(), [1, 2, 3, 4, 5]);
  assert.deepEqual(roles.splitByRole([items[2]]).map((s) => s.role), ["main"]);
  assert.deepEqual(roles.splitByRole([]), []);
});

test("validator: only known roles; commentary/targum only on related material or a commentary link", () => {
  const base = { schema: "chavrusa-library-projection-1", works: [{ id: "W1", title: "A", hebrewTitle: null, category: "Tanach", collection: null, author: null, scheme: "numeric", aliases: [], order: 1 }],
    resources: [{ id: "R1", url: "https://www.sefaria.org/x", title: "x", provider: "Sefaria", format: "text", language: null, associations: [{ workId: "W1", relationship: "related_material", role: "commentary" }], order: 1 }] };
  assert.deepEqual(val.validateProjection(base).filter((e) => /role/.test(e)), []);
  const bad = clone(base); bad.resources[0].associations[0].role = "bogus";
  assert.ok(val.validateProjection(bad).some((e) => /unknown role/.test(e)));
  const wrong = clone(base); wrong.resources[0].associations[0] = { workId: "W1", relationship: "text_reference", role: "targum" };
  assert.ok(val.validateProjection(wrong).some((e) => /needs a related_material/.test(e)));
  const main = clone(base); main.resources[0].associations[0] = { workId: "W1", relationship: "text_reference", role: "main" };
  assert.deepEqual(val.validateProjection(main).filter((e) => /role/.test(e)), []);
});

test("release binding still covers the role: adding or changing one without re-binding is refused", () => {
  const p = clone(cat);
  const r = p.resources.find((x) => x.associations.some((a) => a.role === "commentary"));
  assert.deepEqual(val.validateProjection(p, { requireRelease: true }), [], "the committed catalogue validates against its own bindings");
  r.associations.find((a) => a.role).role = "additional";
  assert.ok(val.validateProjection(p, { requireRelease: true }).some((e) => e.includes(`resource ${r.id}: changed since release approval`)));
});

test("catalogue: roles sit only on related_material, resource identities are untouched, counts are as reviewed", () => {
  let commentary = 0, targum = 0;
  for (const r of cat.resources) for (const a of r.associations) {
    if (!a.role) continue;
    assert.equal(a.relationship, "related_material", r.id);
    assert.ok(a.role === "commentary" || a.role === "targum", `${r.id}: only verified roles are stored`);
    if (a.role === "commentary") commentary++; else targum++;
  }
  assert.equal(commentary, 2049);
  assert.equal(targum, 40);
  assert.equal(new Set(cat.resources.map((r) => r.id)).size, cat.resources.length);
});

test("every Sefer page: each resource appears in exactly one section, Main Text first", () => {
  let checked = 0;
  for (const w of cat.works) {
    const view = wv.buildWorkView(cat, w, {});
    const sections = roles.splitByRole(view.ranked);
    const total = sections.reduce((n, s) => n + s.items.length, 0);
    assert.equal(total, view.ranked.length, w.id);
    assert.equal(new Set(sections.flatMap((s) => s.items.map((i) => i.resource.id))).size, view.ranked.length, `${w.id}: no duplicates`);
    if (sections.length > 1 && sections.some((s) => s.role === "main")) assert.equal(sections[0].role, "main", w.id);
    checked++;
  }
  assert.ok(checked > 200);
  const bereishis = roles.splitByRole(wv.buildWorkView(cat, cat.works.find((w) => w.id === "W0001"), {}).ranked);
  assert.deepEqual(bereishis.map((s) => [s.role, s.items.length]), [["main", 66], ["commentary", 56], ["targum", 2]]);
});

test("the four approved section headings exist in every locale, exactly as approved", () => {
  const want = { en: ["Main Text", "Meforshim", "Targumim", "Additional Learning"], he: ["הטקסט המקורי", "מפרשים", "תרגומים", "לימוד נוסף"],
    fr: ["Texte principal", "Commentaires", "Targoumim", "Étude complémentaire"], es: ["Texto principal", "Comentarios", "Targumim", "Estudio adicional"] };
  for (const [l, v] of Object.entries(want)) {
    const L = draft[l].Library;
    assert.deepEqual([L.secMain, L.secMef, L.secTar, L.secAdd], v, l);
  }
  assert.deepEqual(Object.values(roles.ROLE_HEADING), ["secMain", "secMef", "secTar", "secAdd"]);
});

test("the Sefer page uses the shared sections for general, reference and Parsha views, with eight Meforshim before Show more", () => {
  const page = readFileSync(new URL("../src/app/[locale]/library/[work]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /renderSections\(generalSections\(\), 2\)/);
  assert.match(page, /renderSections\(\s*ROLE_ORDER_VIEW\.map/, "the Parsha view is sectioned too");
  assert.match(page, /g\.role === "commentary" \? list\(g\.entries, 8\)/);
  assert.match(page, /<details className="mt-3">/, "native, keyboard-accessible disclosure");
});
