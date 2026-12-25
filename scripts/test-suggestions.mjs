// Synthetic-member scenarios for the Suggested view's matching rules.
// Only invented profiles: no database, no real member data.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function loadSource(path, dependencies) {
  const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, { exports, URLSearchParams, require(name) {
    assert.ok(Object.hasOwn(dependencies, name), name);
    return dependencies[name];
  } });
  return exports;
}

const options = loadSource("lib/profile-options.ts", {});
const cityCoords = loadSource("lib/city-coords.ts", {});
const filters = loadSource("lib/browse-filters.ts", {
  "@/lib/profile-options": options,
  "@/lib/city-coords": cityCoords,
});
const locations = loadSource("lib/locations.ts", {});
const compatModel = loadSource("lib/compat/model.ts", {});
const compatOptions = loadSource("lib/compat/options.ts", {});
const { buildSuggestions, PER_TOPIC, TOTAL_ROWS } = loadSource("lib/suggestions.ts", {
  "@/lib/compat/model": compatModel,
  "@/lib/compat/options": compatOptions,
  "@/lib/profile-options": options,
  "@/lib/locations": locations,
  "@/lib/browse-filters": filters,
});

// Values built inside the vm sandbox have another realm's prototypes.
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

let n = 0;
const person = (over = {}) => ({
  id: `p${++n}`, name: `Member ${String(n).padStart(3, "0")}`,
  topics: ["gemara"], topic_other: "", level: "intermediate",
  languages: ["en"], study_languages: [], preference: "both",
  frequency: "", time_of_day: "", session_length: "",
  age_range: "", hidden_fields: [], country: "", region: "", city: "",
  neighborhood: "", match_count: 0, ...over,
});
const ids = (result, topic) =>
  result.groups.find((g) => g.topic === topic)?.suggestions.map((s) => s.profile.id) ?? [];
const cell = (s, d) => s.cells.find((c) => c.dimension === d);

test("hard exclusions: no shared subject, no shared language, remote vs in-person", () => {
  const v = person({ preference: "remote" });
  const r = buildSuggestions(v, [
    person({ topics: ["chumash"] }),
    person({ languages: ["he"] }),
    person({ preference: "in_person" }),
    person({ preference: "both" }),
  ]);
  assert.equal(r.shown, 1);
});

test("viewer excluded from own suggestions; empty subjects and no candidates give empty results", () => {
  const v = person();
  assert.equal(buildSuggestions(v, [v]).shown, 0);
  same(buildSuggestions(person({ topics: [] }), [person()]).groups, []);
  same(buildSuggestions(v, []).groups, []);
});

test("beginner is not excluded from an advanced learner, but ranks below a same-level one", () => {
  const v = person({ level: "beginner" });
  const peer = person({ level: "beginner" });
  const far = person({ level: "advanced" });
  const r = buildSuggestions(v, [far, peer]);
  same(ids(r, "gemara"), [peer.id, far.id]);
  assert.equal(cell(r.groups[0].suggestions[1], "level").shared, false);
});

test("incomplete profiles are rated on what they say, never crash", () => {
  const sparse = person({ level: null, languages: [], preference: "both", topics: ["gemara", "bogus"] });
  const bare = { ...person(), languages: null, study_languages: null, hidden_fields: null, level: null, topics: ["gemara"] };
  const r = buildSuggestions(person({ languages: [] }), [sparse, bare]);
  assert.equal(r.shown, 2);
});

test("an age range the member hid is never used", () => {
  const v = person({ age_range: "30s" });
  const hidden = person({ age_range: "30s", hidden_fields: ["age_range"] });
  const open = person({ age_range: "30s" });
  const r = buildSuggestions(v, [hidden, open]);
  same(ids(r, "gemara"), [open.id, hidden.id]);
});

test("two remote learners in different time zones: place reads as remote", () => {
  const v = person({ preference: "remote", country: "US", city: "Brooklyn" });
  const c = person({ preference: "remote", country: "IL", city: "Jerusalem" });
  const s = buildSuggestions(v, [c]).groups[0].suggestions[0];
  same(cell(s, "place").values, [{ kind: "remote" }]);
});

test("in person: same city beats another city", () => {
  const v = person({ preference: "in_person", country: "US", region: "NY", city: "Brooklyn" });
  const near = person({ preference: "in_person", country: "US", region: "NY", city: "Brooklyn" });
  const farAway = person({ preference: "in_person", country: "US", region: "CA", city: "Los Angeles" });
  const r = buildSuggestions(v, [farAway, near]);
  same(ids(r, "gemara"), [near.id, farAway.id]);
  assert.equal(cell(r.groups[0].suggestions[1], "place").shared, false);
});

// Regression: Israel, the UK, France and "Other" have no regions, so every
// profile there stores region "". Two empty strings compared equal and any
// two in-person members in the same country got a shared Place box.
// Regression: a subject listed twice (or a row delivered twice) produced
// duplicate headings and duplicate cards with duplicate React keys.
test("caps: per-subject and total rows hold; held-back counts people", () => {
  const v = person({ topics: ["gemara"] });
  const many = Array.from({ length: PER_TOPIC + 5 }, () => person());
  const r = buildSuggestions(v, many);
  assert.equal(r.groups[0].suggestions.length, PER_TOPIC);
  assert.equal(r.groups[0].total, PER_TOPIC + 5);
  assert.equal(r.heldBack, 5);
  assert.ok(TOTAL_ROWS >= PER_TOPIC);
});

test("someone sharing two subjects appears under both", () => {
  const v = person({ topics: ["gemara", "halacha"] });
  const c = person({ topics: ["halacha", "gemara"] });
  const r = buildSuggestions(v, [c]);
  assert.equal(r.groups.length, 2);
  assert.equal(r.shown, 1);
});
test("regression: no-region countries do not count as the same region", () => {
  const v = person({ preference: "in_person", country: "IL", city: "Jerusalem" });
  const c = person({ preference: "in_person", country: "IL", city: "Eilat" });
  assert.equal(cell(buildSuggestions(v, [c]).groups[0].suggestions[0], "place").shared, false);
});

test("regression: country 'Other' is not one place", () => {
  const v = person({ preference: "in_person", country: "OTHER", city: "Sydney" });
  const c = person({ preference: "in_person", country: "OTHER", city: "Sao Paulo" });
  assert.equal(cell(buildSuggestions(v, [c]).groups[0].suggestions[0], "place").shared, false);
});

test("regression: duplicate subjects and duplicate rows are collapsed", () => {
  const v = person({ topics: ["gemara", "gemara", "halacha"] });
  const c = person({ topics: ["gemara", "gemara"] });
  const r = buildSuggestions(v, [c, { ...c }]);
  assert.equal(r.groups.length, 1);
  assert.equal(r.groups[0].suggestions.length, 1);
  assert.equal(r.groups[0].suggestions[0].sharedTopics.length, 1);
  assert.equal(r.groups[0].total, 1);
});


// Locality needs an anchored city identity (country, plus region where the
// country has them). Ambiguous names earn no locality points.
const inPerson = (over) => person({ preference: "in_person", ...over });
const placeOf = (v, c) => cell(buildSuggestions(v, [c]).groups[0].suggestions[0], "place");

test("locality: identical city names in different regions earn nothing", () => {
  const p = placeOf(
    inPerson({ country: "US", region: "IL", city: "Springfield" }),
    inPerson({ country: "US", region: "MA", city: "Springfield" }),
  );
  assert.equal(p.shared, false);
});

test("locality: identical city names under country Other earn nothing", () => {
  const p = placeOf(
    inPerson({ country: "OTHER", region: "", city: "Newcastle" }),
    inPerson({ country: "OTHER", region: "", city: "Newcastle" }),
  );
  assert.equal(p.shared, false);
});

test("locality: missing geographic information earns nothing", () => {
  assert.equal(placeOf(inPerson({ city: "Brooklyn" }), inPerson({ city: "Brooklyn" })).shared, false);
  assert.equal(placeOf(
    inPerson({ country: "US", region: "", city: "Brooklyn" }),
    inPerson({ country: "US", region: "", city: "Brooklyn" })).shared, false);
  assert.equal(placeOf(
    inPerson({ country: "", region: "NY", city: "Brooklyn" }),
    inPerson({ country: "", region: "NY", city: "Brooklyn" })).shared, false);
});

test("locality: confirmed same city is still a positive control", () => {
  assert.equal(placeOf(
    inPerson({ country: "US", region: "NY", city: "Brooklyn" }),
    inPerson({ country: "US", region: "NY", city: "brooklyn" })).shared, true);
  assert.equal(placeOf(
    inPerson({ country: "IL", city: "Jerusalem" }),
    inPerson({ country: "IL", city: "Jerusalem" })).shared, true);
});

// ── private learning compatibility (ranking only; never exclusion; no data = today's order)
const A = (general, extra = {}) => ({ v: 1, general, subjects: {}, ...extra });
const reading = A({ role: { own: ["read_aloud"], want: "complement" }, pace: { own: ["slow"], want: "same" }, depth: { own: ["pshat"], want: "same" } });
const listening = A({ role: { own: ["listen"], want: "complement" }, pace: { own: ["slow"], want: "same" }, depth: { own: ["pshat"], want: "same" } });
const clashing = A({ pace: { own: ["fast"], want: "same", important: true }, depth: { own: ["iyun"], want: "same" } });

test("compat data lifts a complementary pair and lowers a clash, within the same subject", () => {
  const v = person({ id: "v" });
  const clash = person({ id: "a-clash", name: "Aaa" });
  const plain = person({ id: "b-plain", name: "Bbb" });
  const fit = person({ id: "c-fit", name: "Ccc" });
  const side = (answers) => ({ answers, level: "intermediate" });
  const input = { viewer: side(reading), byId: new Map([["a-clash", side(clashing)], ["c-fit", side(listening)]]) };
  const none = buildSuggestions(v, [clash, plain, fit]);
  same(ids(none, "gemara"), ["a-clash", "b-plain", "c-fit"]); // today's order: by name
  const withCompat = buildSuggestions(v, [clash, plain, fit], input);
  same(ids(withCompat, "gemara"), ["c-fit", "b-plain", "a-clash"]);
  assert.equal(withCompat.groups[0].suggestions[0].fit.gemara, "strong");
  assert.equal(withCompat.shown, 3); // nobody excluded
});
test("compat never carries more than a positive tier onto a suggestion", () => {
  const v = person({ id: "v" });
  const c = person({ id: "c" });
  const side = (answers) => ({ answers, level: null });
  const r = buildSuggestions(v, [c], { viewer: side(reading), byId: new Map([["c", side(clashing)]]) });
  assert.equal(r.groups[0].suggestions[0].fit, undefined); // tension is ranking-only and invisible
  assert.ok(!JSON.stringify(r).includes("read_aloud"));
});
