// Run with node --test scripts/test-library.mjs.
//
// Torah Library logic: reference input, relevance classification, ranking and
// the featured card, language filtering, search, fail-closed validation and
// the release switch. Synthetic data only; the real catalogue projection is
// tested separately and only when it exists locally.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";
import { buildProjection, scopeFromRegister } from "./build-library-projection.mjs";

const ref = loadLib("reference");
const cls = loadLib("classify");
const rank = loadLib("rank");
const lang = loadLib("language");
const search = loadLib("search");
const val = loadLib("validate");
const rel = loadLib("release");
const view = loadLib("view");

const synthetic = JSON.parse(readFileSync(new URL("../src/content/library/synthetic.json", import.meta.url), "utf8"));
const clone = (x) => JSON.parse(JSON.stringify(x));
const plain = (x) => JSON.parse(JSON.stringify(x));
const bavli = (daf, amud) => ({ scheme: "bavli", workId: "S-W1", daf, amud });

// ---------- reference input ----------

test("daf with an amud parses in Latin and Hebrew", () => {
  assert.deepEqual(plain(ref.parseReferenceInput("2a")), { kind: "daf", daf: 2, amud: "a" });
  assert.deepEqual(plain(ref.parseReferenceInput("13b")), { kind: "daf", daf: 13, amud: "b" });
  assert.deepEqual(plain(ref.parseReferenceInput("daf 13 a")), { kind: "daf", daf: 13, amud: "a" });
  assert.deepEqual(plain(ref.parseReferenceInput("ב׳ ע״א")), { kind: "daf", daf: 2, amud: "a" });
  assert.deepEqual(plain(ref.parseReferenceInput("י״ג ע״ב")), { kind: "daf", daf: 13, amud: "b" });
  assert.deepEqual(plain(ref.parseReferenceInput("ט״ו ע״א")), { kind: "daf", daf: 15, amud: "a" });
});

test("a bare daf number is ambiguous and never guesses an amud", () => {
  assert.deepEqual(plain(ref.parseReferenceInput("2")), { kind: "ambiguous-daf", daf: 2 });
  assert.deepEqual(plain(ref.parseReferenceInput("דף ב׳")), { kind: "ambiguous-daf", daf: 2 });
  assert.equal(ref.parseReferenceInput("57").kind, "ambiguous-daf");
});

test("perek, junk and out-of-range input", () => {
  assert.deepEqual(plain(ref.parseReferenceInput("perek 3")), { kind: "perek", perek: 3 });
  assert.deepEqual(plain(ref.parseReferenceInput("פרק ג׳")), { kind: "perek", perek: 3 });
  for (const bad of ["", "   ", "abc", "0a", "1a", "999a", "2c", "<script>"]) {
    assert.equal(ref.parseReferenceInput(bad).kind, "unsupported", bad);
  }
  assert.equal(ref.parseReferenceInput("2a".repeat(40)).kind, "unsupported");
});

// ---------- classification ----------

test("exact only for the reviewed amud itself", () => {
  const rs = synthetic.resources;
  const byId = (req) => Object.fromEntries(cls.classifyResources(rs, req).map((c) => [c.resource.id, c.relevance]));
  const a = byId(bavli(2, "a"));
  assert.equal(a["S-R1"], "exact");
  assert.equal(a["S-R2"], "related", "a daf lesson with the amud not fixed has no verified overlap: never exact, never partial");
  assert.equal(a["S-R3"], "partial", "a wider series is partial");
  assert.equal(a["S-R4"], "related", "a work landing is related");
  const b = byId(bavli(2, "b"));
  assert.equal(b["S-R1"], "related", "2a lesson is not about 2b");
  assert.equal(b["S-R3"], "partial", "2a-13a covers 2b");
  const far = byId(bavli(40, "a"));
  assert.equal(far["S-R3"], "related", "outside the range stays related, not hidden");
});

test("nothing is promoted to exact when the exact item is absent", () => {
  const rs = synthetic.resources.filter((r) => r.id !== "S-R1");
  const out = cls.classifyResources(rs, bavli(2, "a"));
  assert.ok(out.every((c) => c.relevance !== "exact"));
});

test("a commentary resource is never exact for its base work", () => {
  const out = cls.classifyResources(synthetic.resources, bavli(2, "a"));
  assert.equal(out.find((c) => c.resource.id === "S-R5"), undefined);
});

test("unparsed and non-reference relationships never match a reference", () => {
  const rs = clone(synthetic.resources);
  rs[0].associations[0].scope = { scheme: "unparsed" };
  assert.equal(cls.classifyResources(rs, bavli(2, "a")).find((c) => c.resource.id === "S-R1").relevance, "related");
  const lp = clone(synthetic.resources)[3];
  lp.associations[0].scope = { scheme: "bavli", from: { daf: 2, amud: "a" }, to: { daf: 2, amud: "a" } };
  assert.equal(cls.classifyResources([lp], bavli(2, "a"))[0].relevance, "related");
});

test("numeric scopes: chapter request, verse request", () => {
  const scope = { scheme: "numeric", from: [1, 1], to: [1, 1] };
  assert.equal(cls.scopeRelevance(scope, { scheme: "numeric", workId: "x", parts: [1, 1] }), "exact");
  assert.equal(cls.scopeRelevance(scope, { scheme: "numeric", workId: "x", parts: [1] }), "partial");
  assert.equal(cls.scopeRelevance(scope, { scheme: "numeric", workId: "x", parts: [2, 1] }), null);
  const chap = { scheme: "numeric", from: [1], to: [1] };
  assert.equal(cls.scopeRelevance(chap, { scheme: "numeric", workId: "x", parts: [1, 3] }), "partial");
  assert.equal(cls.scopeRelevance(chap, { scheme: "numeric", workId: "x", parts: [1] }), "exact");
});

// ---------- ranking and featured ----------

const items = (mut) => {
  const rs = clone(synthetic.resources);
  mut?.(rs);
  return cls.classifyResources(rs, bavli(2, "a"));
};
const noPrefs = { languages: [], format: null };

test("order is relevance, then editorial order: never alphabetical", () => {
  const rs = clone(synthetic.resources);
  rs[0].title = "Zzz last alphabetically";
  rs[1].title = "Aaa first alphabetically";
  const ranked = rank.rankResults(cls.classifyResources(rs, bavli(2, "a")), noPrefs);
  assert.equal(ranked[0].resource.id, "S-R1");
  assert.deepEqual(ranked.map((c) => c.relevance), ["exact", "partial", "related", "related"]);
  assert.deepEqual(ranked.filter((c) => c.relevance === "related").map((c) => c.resource.id), ["S-R2", "S-R4"]);
});

test("a single exact match is featured for being exact, with no language claim", () => {
  const f = rank.pickFeatured(rank.rankResults(items(), noPrefs), noPrefs);
  assert.equal(f.item.resource.id, "S-R1");
  assert.deepEqual(f.reasons, ["exact"]);
});

test("equal exact matches get equal treatment: no featured card", () => {
  const two = items((rs) => {
    rs[1].associations[0].scope = clone(rs[0].associations[0].scope);
  });
  assert.equal(rank.pickFeatured(rank.rankResults(two, noPrefs), noPrefs), null);
});

test("verified language and format can break a tie, and only verified ones", () => {
  const mut = (rs) => {
    rs[1].associations[0].scope = clone(rs[0].associations[0].scope);
    rs[1].language = "en";
  };
  const prefs = { languages: ["en"], format: null };
  const f = rank.pickFeatured(rank.rankResults(items(mut), prefs), prefs);
  assert.equal(f.item.resource.id, "S-R2");
  assert.deepEqual(f.reasons, ["exact", "language"]);
  // an unknown language never counts as a match for a preference
  const none = items((rs) => {
    rs[1].associations[0].scope = clone(rs[0].associations[0].scope);
  });
  assert.equal(rank.pickFeatured(rank.rankResults(none, prefs), prefs), null);
  // format tie-break
  const fmt = { languages: [], format: "video" };
  const f2 = rank.pickFeatured(rank.rankResults(items((rs) => {
    rs[1].associations[0].scope = clone(rs[0].associations[0].scope);
  }), fmt), fmt);
  assert.equal(f2.item.resource.id, "S-R2");
  assert.deepEqual(f2.reasons, ["exact", "format"]);
});

test("no exact match means no featured card", () => {
  const rs = synthetic.resources.filter((r) => r.id !== "S-R1");
  const ranked = rank.rankResults(cls.classifyResources(rs, bavli(2, "a")), noPrefs);
  assert.equal(rank.pickFeatured(ranked, noPrefs), null);
});

// ---------- language ----------

test("no verified language: no named facet, unknown stays under All languages", () => {
  // S-W7 is the one synthetic work with verified languages (for the browser checks); it is not part of this case.
  const noLang = synthetic.resources.filter((r) => !r.associations.some((a) => a.workId === "S-W7"));
  assert.deepEqual(plain(lang.languageFacets(noLang)), []);
  assert.equal(lang.hasUnknownLanguage(noLang), true);
  const all = cls.classifyResources(noLang, bavli(2, "a"));
  assert.equal(lang.filterByLanguage(all, []).length, all.length);
  assert.equal(lang.filterByLanguage(all, ["he"]).length, 0, "unknown never matches a named language");
});

test("a verified language appears as a facet and filters with OR semantics", () => {
  const rs = clone(synthetic.resources);
  rs[0].language = "en";
  rs[1].language = "he";
  assert.deepEqual(lang.languageFacets(rs).map((f) => f.code), ["en", "he"]);
  const all = cls.classifyResources(rs, bavli(2, "a"));
  assert.deepEqual(lang.filterByLanguage(all, ["en", "he"]).map((c) => c.resource.id).sort(), ["S-R1", "S-R2"]);
  assert.deepEqual(lang.filterByLanguage(all, ["he"]).map((c) => c.resource.id), ["S-R2"]);
});

test("a Hebrew title never satisfies a Hebrew filter", () => {
  const rs = clone(synthetic.resources);
  rs[0].title = "ברכות ב׳ ע״א · שיעור";
  const all = cls.classifyResources(rs, bavli(2, "a"));
  assert.equal(lang.filterByLanguage(all, ["he"]).length, 0);
});

// ---------- search ----------

test("search finds a work by canonical title, alias and Hebrew title", () => {
  const idx = search.buildIndex(synthetic.works);
  for (const q of ["Berachos", "berakhot", "ברכות", "תלמוד בבלי ברכות"]) {
    assert.ok(search.searchWorks(idx, q).some((w) => w.id === "S-W1"), q);
  }
  assert.equal(search.searchWorks(idx, "").length, 0);
});

test("exact title ties are all kept and come before prefixes", () => {
  const works = [
    { id: "A2", title: "Sichos", hebrewTitle: null, category: "x", collection: null, author: null, scheme: null, aliases: [], order: 2 },
    { id: "A1", title: "Sichos", hebrewTitle: null, category: "x", collection: null, author: "Rebbe", scheme: null, aliases: [], order: 1 },
    { id: "A3", title: "Sichos Kodesh", hebrewTitle: null, category: "x", collection: null, author: null, scheme: null, aliases: [], order: 0 },
  ];
  assert.deepEqual(search.searchWorks(search.buildIndex(works), "sichos").map((w) => w.id), ["A1", "A2", "A3"]);
});

test("a trailing reference is split off and parsed; bare numbers stay ambiguous", () => {
  const idx = search.buildIndex(synthetic.works);
  const r = search.searchWithReference(idx, "Berachos 2a");
  assert.equal(r.reference.work.id, "S-W1");
  assert.equal(r.reference.parsed.kind, "daf");
  const amb = search.searchWithReference(idx, "Berachos 2");
  assert.equal(amb.reference.parsed.kind, "ambiguous-daf");
  const heb = search.searchWithReference(idx, "ברכות ב׳ ע״ב");
  assert.equal(heb.reference.parsed.amud, "b");
  const plain = search.searchWithReference(idx, "Berachos");
  assert.equal(plain.reference, null);
});

test("long input is capped and treated as plain text", () => {
  const idx = search.buildIndex(synthetic.works);
  assert.doesNotThrow(() => search.searchWorks(idx, "<img src=x onerror=1>".repeat(50)));
  assert.equal(search.searchWorks(idx, "x".repeat(5000)).length, 0);
});

// ---------- validation ----------

test("the synthetic projection is valid", () => {
  assert.deepEqual(plain(val.validateProjection(synthetic)), []);
});

test("validation fails closed", () => {
  const bad = (mut) => {
    const p = clone(synthetic);
    mut(p);
    return val.validateProjection(p);
  };
  assert.ok(bad((p) => (p.resources[0].url = "http://example.org/x")).length, "http destination");
  assert.ok(bad((p) => (p.resources[0].url = "https://user:pw@example.org/x")).length, "credentials in url");
  assert.ok(bad((p) => (p.resources[0].url = "javascript:alert(1)")).length, "script url");
  assert.ok(bad((p) => (p.resources[0].scope_limit = "private note")).length, "private field");
  assert.ok(bad((p) => (p.resources[0].associations[0].workId = "NOPE")).length, "unknown work");
  assert.ok(bad((p) => (p.resources[1].id = "S-R1")).length, "duplicate id");
  assert.ok(bad((p) => (p.resources[0].associations = [])).length, "no association and not standalone");
  assert.ok(bad((p) => (p.works[1].commentaryOn.workId = "NOPE")).length, "dangling commentary");
  assert.ok(bad((p) => (p.resources[3].associations[0].scope = { scheme: "bavli", from: { daf: 2, amud: "a" }, to: { daf: 2, amud: "a" } })).length, "scope on a landing page");
  assert.ok(val.validateProjection(synthetic, { approvedIds: new Set(["S-R1"]) }).length, "unapproved resource");
  assert.ok(val.validateProjection(synthetic, { approvedIds: new Set(synthetic.resources.map((r) => r.id)), heldIds: new Set(["S-R2"]) }).length, "held resource");
});

// ---------- release switch ----------

test("the released library is always public mode; no environment can reach private data or turn it off", () => {
  assert.equal(rel.LIBRARY_PUBLIC_RELEASED, true);
  for (const env of [{}, { LIBRARY_MODE: "public" }, { LIBRARY_MODE: "private", NODE_ENV: "production" }, { LIBRARY_MODE: "private", NODE_ENV: "development" }, { LIBRARY_MODE: "off", NODE_ENV: "production" }]) {
    assert.equal(rel.libraryMode(env), "public", JSON.stringify(env));
    assert.notEqual(rel.libraryMode(env), "private", "released builds never read the private projection");
    assert.equal(rel.libraryEnabled(env), true);
  }
});

// ---------- projection builder ----------

test("register references become structured scopes only when confident", () => {
  assert.deepEqual(plain(scopeFromRegister("bavli", "Berakhot 2a")), { scheme: "bavli", from: { daf: 2, amud: "a" }, to: { daf: 2, amud: "a" } });
  assert.deepEqual(plain(scopeFromRegister("bavli", "Berakhot, daf 2 (amud not fixed)")), { scheme: "bavli", from: { daf: 2, amud: null }, to: { daf: 2, amud: null } });
  assert.equal(scopeFromRegister("numeric", "5719, part 1"), null, "a year is not a chapter");
  assert.equal(scopeFromRegister("numeric", "Mitzvas Milah"), null);
  assert.deepEqual(scopeFromRegister("numeric", "Yoreh Deah 87:6–10, starts during 6").to, [87, 10]);
});

test("the builder keeps approved listings only and hides research fields", () => {
  const register = {
    approved_listings: [
      { listing_id: "R1", editorial_status: "approved_for_future_listing", destination_url: "https://example.org/a", title: "A", provider: "P", format: "text", scope_limit: "secret", reference: "Berakhot 2a", language_metadata_unverified: "en",
        work_associations: [{ work_id: "W1", relationship: "text_reference", reference: "Berakhot 2a" }] },
      { listing_id: "R2", editorial_status: "held_not_approved", destination_url: "https://example.org/b", title: "B", provider: "P", format: "text",
        work_associations: [{ work_id: "W1", relationship: "work_landing" }] },
    ],
  };
  const baseline = { work_index: [{ id: "W1", title: "Berachos", hebrew_title: "ברכות", category: "Gemara", reference_scheme: "daf-optional-amud", aliases: [] }] };
  const p = buildProjection(register, baseline);
  assert.deepEqual(p.resources.map((r) => r.id), ["R1"]);
  assert.equal(p.resources[0].language, null, "unverified hints are never copied");
  assert.deepEqual(plain(val.validateProjection(p)), []);
  assert.ok(!JSON.stringify(p).includes("secret"));
});

// ---------- the real catalogue, when present locally ----------

const realPath = new URL("../src/content/library/private/projection.json", import.meta.url);
test("real private projection: 350 approved destinations, valid, Berachos 2a flow", { skip: !existsSync(realPath) }, () => {
  const p = JSON.parse(readFileSync(realPath, "utf8"));
  assert.equal(p.resources.length, 350);
  assert.deepEqual(plain(val.validateProjection(p)), []);
  assert.ok(p.resources.every((r) => r.language === null), "no language is verified yet");
  const idx = search.buildIndex(p.works);
  const r = search.searchWithReference(idx, "Berachos 2a");
  assert.equal(r.reference.work.id, "W0041");
  const req = { scheme: "bavli", workId: "W0041", daf: 2, amud: "a" };
  const out = cls.classifyResources(p.resources, req);
  const ex = out.filter((c) => c.relevance === "exact").map((c) => c.resource.id);
  const pa = out.filter((c) => c.relevance === "partial").map((c) => c.resource.id).sort();
  assert.deepEqual(ex, ["R0004"]);
  assert.deepEqual(pa, [], "the daf-2 lessons have no verified amud overlap, so they are Related");
  assert.deepEqual(out.filter((c) => c.relevance === "related").map((c) => c.resource.id).sort(), ["R0005", "R0006", "R0185", "R0318"]);
  const prefs = { languages: [], format: null };
  assert.equal(rank.pickFeatured(rank.rankResults(out, prefs), prefs).item.resource.id, "R0004");
  // Only the four resources with scoped evidence (R0011, R0008, R0031, R0032) carry languages: Hebrew and English each.
  assert.deepEqual(plain(lang.languageFacets(p.resources)), [{ code: "en", count: 6 }, { code: "he", count: 6 }]);
});

// ---------- view helpers, sitemap paths, draft wording ----------

const paths = loadLib("paths");

test("URL state keeps the learner's choices and drops defaults", () => {
  assert.equal(view.stateQuery({ ref: "2a", format: "all", lang: [] }), "?ref=2a");
  assert.equal(view.stateQuery({ ref: "2a", format: "audio", lang: ["en", "he"], ed: "Vilna" }), "?ref=2a&format=audio&lang=en&lang=he&ed=Vilna");
  assert.equal(view.stateQuery({ ref: "2a", format: "audio" }, { format: "all" }), "?ref=2a");
  assert.equal(view.parseFormatFilter("<script>"), "all");
  assert.equal(view.matchesFormat("mixed", "text"), false);
  assert.equal(view.matchesFormat("mixed", "all"), true);
});

test("work slugs start with the stable ID, so a changed title never changes identity", () => {
  assert.equal(view.workSlug({ id: "W0041", title: "Talmud Bavli: Berachos" }), "W0041-talmud-bavli-berachos");
  assert.equal(view.workSlug({ id: "W0041", title: "תלמוד" }), "W0041");
});

test("sitemap paths list the library and only works that have resources", () => {
  const p = clone(synthetic);
  p.works.push({ id: "S-W99", title: "Empty", hebrewTitle: null, category: "x", collection: null, author: null, scheme: null, aliases: [], order: 9 });
  const list = [...paths.libraryPathsFor(p)];
  assert.ok(list.includes("/library"));
  assert.ok(list.includes("/library/directory"));
  assert.ok(list.includes("/library/S-W1-talmud-bavli-berachos"));
  assert.ok(!list.some((x) => x.includes("S-W99")));
});

test("Hebrew daf labels round-trip through the parser", () => {
  for (const [daf, amud] of [[2, "a"], [13, "b"], [15, "a"], [16, "b"], [108, "a"], [120, "b"]]) {
    const label = ref.hebrewDafLabel(daf, amud);
    assert.deepEqual(plain(ref.parseReferenceInput(label)), { kind: "daf", daf, amud }, label);
  }
});

test("draft wording exists in all four locales with identical keys, and stays out of messages/*.json", () => {
  const draft = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
  const keys = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
  const en = keys(draft.en).sort();
  for (const l of ["he", "fr", "es"]) assert.deepEqual(keys(draft[l]).sort(), en, l);
  assert.equal(draft.he.Library.disc, "הקישורים נפתחים באתרים אחרים. Chavrusa Link אינו מארח את תוכני הספרייה, וחומרי הלימוד נשארים באתרי המוציאים לאור.");
  assert.equal(draft.en.Library.disc, "Links open on other websites. Chavrusa Link does not host the library content, and learning materials remain on the publishers’ websites.");
  for (const l of ["en", "he", "fr", "es"]) {
    const m = JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8"));
    assert.equal(m.Library, undefined, `${l}: unapproved wording must not be in messages yet`);
  }
});

// ---------- work view (synthetic fixtures for editions, languages, schemes) ----------

const wv = loadLib("workview");

function fixture() {
  const p = clone(synthetic);
  // Two text editions of Berachos 2a, one verified-English audio lesson.
  p.resources.push(
    { id: "S-R7", url: "https://example.org/synthetic/7", title: "Synthetic: Vilna text 2a", provider: "Example", format: "text", language: null, order: 7,
      associations: [{ workId: "S-W1", relationship: "text_reference", edition: "Vilna", referenceLabel: "Berachos 2a", scope: { scheme: "bavli", from: { daf: 2, amud: "a" }, to: { daf: 2, amud: "a" } } }] },
    { id: "S-R8", url: "https://example.org/synthetic/8", title: "Synthetic: Modern text 2a", provider: "Example", format: "text", language: null, order: 8,
      associations: [{ workId: "S-W1", relationship: "text_reference", edition: "Modern", referenceLabel: "Berachos 2a", scope: { scheme: "bavli", from: { daf: 2, amud: "a" }, to: { daf: 2, amud: "a" } } }] },
  );
  return p;
}
const berachos = (p) => p.works.find((w) => w.id === "S-W1");

test("daf lesson with amud not fixed is Related, never Partial or Exact", () => {
  const v = wv.buildWorkView(fixture(), berachos(fixture()), { ref: "2a" });
  const ids = (k) => v.byRelevance[k].map((c) => c.resource.id).sort();
  assert.ok(ids("exact").includes("S-R1"));
  assert.ok(ids("related").includes("S-R2"));
  assert.ok(!ids("partial").includes("S-R2"));
  assert.ok(ids("partial").includes("S-R3"));
});

test("editions: prompt without preselection, text blocked until chosen, media unaffected", () => {
  const p = fixture();
  const v = wv.buildWorkView(p, berachos(p), { ref: "2a" });
  assert.equal(v.editionMatters, true);
  assert.deepEqual(plain(v.editions).sort(), ["Modern", "Vilna"]);
  assert.ok(v.blocked.has("S-R7") && v.blocked.has("S-R8"));
  assert.ok(!v.blocked.has("S-R1"), "audio never needs an edition");
  const chosen = wv.buildWorkView(p, berachos(p), { ref: "2a", ed: "Vilna" });
  assert.equal(chosen.blocked.size, 0);
  const ids = chosen.ranked.map((c) => c.resource.id);
  assert.ok(ids.includes("S-R7") && !ids.includes("S-R8"));
  const bogus = wv.buildWorkView(p, berachos(p), { ref: "2a", ed: "Nonexistent" });
  assert.ok(bogus.blocked.has("S-R7"), "an unknown edition value is ignored, not trusted");
});

test("verified languages: facets appear only for verified data; unknown stays under All", () => {
  const none = wv.buildWorkView(fixture(), berachos(fixture()), { ref: "2a" });
  assert.deepEqual(none.facets, []);
  assert.equal(none.unknownPresent, true);
  const p = fixture();
  p.resources.find((r) => r.id === "S-R1").language = "en";
  const v = wv.buildWorkView(p, berachos(p), { ref: "2a" });
  assert.deepEqual(plain(v.facets).map((f) => f.code), ["en"]);
  const en = wv.buildWorkView(p, berachos(p), { ref: "2a", lang: ["en"] });
  assert.deepEqual(en.ranked.map((c) => c.resource.id), ["S-R1"], "unknown-language items never match a named filter");
  const all = wv.buildWorkView(p, berachos(p), { ref: "2a", lang: [] });
  assert.ok(all.ranked.length > 1);
});

test("reference statuses are honest: ambiguous, perek unavailable, unreadable", () => {
  const p = fixture();
  assert.equal(wv.buildWorkView(p, berachos(p), { ref: "2" }).refStatus, "ambiguous-daf");
  assert.equal(wv.buildWorkView(p, berachos(p), { ref: "perek 3" }).refStatus, "perek-unavailable");
  assert.equal(wv.buildWorkView(p, berachos(p), { ref: "banana" }).refStatus, "unreadable");
  assert.equal(wv.buildWorkView(p, berachos(p), {}).refStatus, "browse");
});

test("numeric scheme (Tanya chapter) resolves; works without a scheme offer no box", () => {
  const p = fixture();
  const tanya = p.works.find((w) => w.id === "S-W3");
  const v = wv.buildWorkView(p, tanya, { ref: "1" });
  assert.equal(v.box, "numeric");
  assert.deepEqual(v.byRelevance.exact.map((c) => c.resource.id), ["S-R6"]);
  assert.equal(wv.buildWorkView(p, tanya, { ref: "abc" }).refStatus, "unreadable");
  const noScheme = { ...tanya, scheme: null };
  assert.equal(wv.buildWorkView(p, noScheme, { ref: "1" }).box, null);
});

test("commentaries appear only for exact or partial matches; nearby references come from data", () => {
  const p = fixture();
  const v = wv.buildWorkView(p, berachos(p), { ref: "2a" });
  assert.deepEqual(v.commentaries.map((c) => c.work.id), ["S-W2"]);
  const other = wv.buildWorkView(p, berachos(p), { ref: "5a" });
  assert.deepEqual(other.commentaries, []);
  assert.equal(v.available.previous, null);
  assert.equal(other.available.previous, "2a");
  // sequence is strict adjacency, independent of which places have data
  assert.deepEqual(plain(v.sequence), { previous: null, next: "2b" });
  assert.deepEqual(plain(other.sequence), { previous: "4b", next: "5b" });
  const b = wv.buildWorkView(p, berachos(p), { ref: "2b" });
  assert.deepEqual(plain(b.sequence), { previous: "2a", next: "3a" });
  const t1 = wv.buildWorkView(p, p.works.find((w) => w.id === "S-W3"), { ref: "1" });
  assert.deepEqual(plain(t1.sequence), { previous: null, next: null }, "no verified chapter bound: no Next");
});

test("featured card needs a single exact winner after verified preferences", () => {
  const p = fixture();
  const v = wv.buildWorkView(p, berachos(p), { ref: "2a" });
  assert.equal(v.featured, null, "several equal exact results: no featured card");
});

test("draft copy has the new strings in all four locales", () => {
  const d = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
  for (const k of ["perekNA", "jumpPhNum", "diH", "diD", "showing", "more", "subjSearch"]) {
    for (const l of ["en", "he", "fr", "es"]) assert.ok(d[l].Library[k], `${l}.${k}`);
  }
  for (const k of ["subjectTitle", "subjectDescription", "referenceTitle"]) {
    for (const l of ["en", "he", "fr", "es"]) assert.ok(d[l].Meta[k], `${l}.${k}`);
  }
});

// ---------- numeric references in the search box ----------

test("search box: 'Tanya 1' goes to the numeric work; 'Berachos 1:1' never lands on a Bavli work", () => {
  const idx = search.buildIndex(synthetic.works);
  const r = search.searchWithReference(idx, "Tanya 1");
  assert.equal(r.reference.work.id, "S-W3");
  assert.deepEqual(plain(r.reference.parsed), { kind: "numeric", parts: [1] });
  assert.equal(search.searchWithReference(idx, "Berachos 1:1").reference, null);
  assert.equal(search.searchWithReference(idx, "Berachos 2a").reference.work.id, "S-W1");
});

// ---------- production catalogue-exposure safeguards (automated) ----------

import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === "node_modules" || name === ".next" || name === ".git") continue;
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

test("exposure: committed library content is synthetic or draft copy only", () => {
  const dir = join(root, "src/content/library");
  const files = readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile());
  // The only real content allowed here is the release catalogue, and only with a release manifest that names its authorization.
  assert.deepEqual(files.filter((f) => f !== "catalogue.json").sort(), ["aramaic-targumim.json", "bavli-perakim.json", "chabad-structures.json", "commentary-order.json", "directory.json", "draft-copy.json", "hebrew-titles.json", "language-approvals.json", "languages.json", "learning.json", "proposed-structures.json", "roles.json", "section-scopes.json", "structure-approvals.json", "structures.json", "synthetic.json", "withdrawals.json"]);
  // learning.json holds the four owner-approved Chumash learning entries, none a catalogue record (ID/URL binding: test-library-ux03b04bc.mjs).
  assert.equal(JSON.parse(readFileSync(join(dir, "learning.json"), "utf8")).entries.length, 4);
  if (files.includes("catalogue.json")) {
    const cat = JSON.parse(readFileSync(join(dir, "catalogue.json"), "utf8"));
    assert.ok(cat.release && cat.release.manifestId && cat.release.authorizedBy && /^\d{4}-\d{2}-\d{2}$/.test(cat.release.authorizedOn), "catalogue carries its release authorization");
    assert.equal(Object.keys(cat.release.bindings).length, cat.resources.length, "every resource is bound by the manifest");
    assert.ok(cat.resources.every((r) => !("languages" in r)), "unverified language hints are not published");
  }
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "withdrawals.json"), "utf8")), { withdrawn: [] }, "committed withdrawal list holds IDs only");
  const hosts = new Set([...readFileSync(join(dir, "synthetic.json"), "utf8").matchAll(/https?:\/\/([^/"]+)/g)].map((m) => m[1]));
  assert.deepEqual([...hosts], ["example.org"]);
});

test("exposure: private projection is git-ignored and nothing public can serve it", () => {
  assert.match(readFileSync(join(root, ".gitignore"), "utf8"), /^\/src\/content\/library\/private\/$/m);
  const pub = existsSync(join(root, "public")) ? walk(join(root, "public")) : [];
  for (const f of pub) assert.doesNotMatch(f.slice(join(root, "public").length), /library|catalogue|projection|register/i, f);
});

test("exposure: only the server data module may touch the private projection, never via import", () => {
  const offenders = [];
  for (const f of walk(join(root, "src"))) {
    if (!/\.(ts|tsx|js|jsx|mjs)$/.test(f)) continue;
    const text = readFileSync(f, "utf8");
    if (/library[\\/]private|catalogue\.json/.test(text) && !/lib[\\/]library[\\/]data\.ts$/.test(f)) offenders.push(f);
    if (/from\s+["'][^"']*library\/(private|catalogue)/.test(text)) offenders.push(f);
    if (/use client/.test(text.slice(0, 40)) && /@\/lib\/library\/data/.test(text)) offenders.push(f);
  }
  assert.deepEqual(offenders, []);
  const data = readFileSync(join(root, "src/lib/library/data.ts"), "utf8");
  assert.doesNotMatch(data, /^import .*private/m, "private projection is read with fs at request time, not imported (never bundled)");
});

test("exposure: environment can never make the library public or enable private mode in production", () => {
  const saved = { m: process.env.LIBRARY_MODE, n: process.env.NODE_ENV };
  try {
    // Released: the mode is public whatever the environment says, so private mode (and the private projection) is unreachable.
    process.env.LIBRARY_MODE = "public";
    process.env.NODE_ENV = "production";
    assert.equal(rel.libraryMode(), "public");
    process.env.LIBRARY_MODE = "private";
    assert.equal(rel.libraryMode(), "public");
    assert.equal(rel.libraryEnabled(), true);
    process.env.NODE_ENV = "development";
    assert.equal(rel.libraryMode(), "public");
    process.env.LIBRARY_MODE = "true";
    assert.equal(rel.libraryMode(), "public");
  } finally {
    if (saved.m === undefined) delete process.env.LIBRARY_MODE;
    else process.env.LIBRARY_MODE = saved.m;
    process.env.NODE_ENV = saved.n;
  }
});

test("exposure: public mode requires a release manifest whenever the catalogue has works or resources", () => {
  const src = readFileSync(new URL("../src/lib/library/data.ts", import.meta.url), "utf8");
  assert.match(src, /requireRelease:\s*mode === "public" && \(projection\.resources\.length > 0 \|\| projection\.works\.length > 0\)/);
  const p = clone(synthetic);
  p.resources = [];
  assert.ok(p.works.length > 0);
  assert.ok(val.validateProjection(p, { requireRelease: true }).some((e) => /manifest/.test(e)), "works without resources still need a manifest");
});

test("exposure: a public projection without a release manifest is refused", () => {
  const p = clone(synthetic);
  assert.ok(val.validateProjection(p, { requireRelease: true }).some((e) => /manifest/.test(e)));
  p.release = { manifestId: "m", authorizedBy: "owner", authorizedOn: "2026-01-01" };
  assert.ok(val.validateProjection(p, { requireRelease: true }).some((e) => /bindings/.test(e)));
  p.release.bindings = Object.fromEntries(p.resources.map((r) => [r.id, val.bindingOf(r)]));
  assert.deepEqual(val.validateProjection(p, { requireRelease: true }), []);
});

test("FIL03: OR within languages, AND across format", () => {
  const p = fixture();
  p.resources.find((r) => r.id === "S-R1").language = "en"; // audio
  p.resources.find((r) => r.id === "S-R3").language = "he"; // audio
  p.resources.find((r) => r.id === "S-R2").language = "en"; // video
  const ids = (q) => wv.buildWorkView(p, berachos(p), { ref: "2a", ...q }).ranked.map((c) => c.resource.id).sort();
  assert.deepEqual(ids({ lang: ["en", "he"], format: "audio" }), ["S-R1", "S-R3"]);
  assert.deepEqual(ids({ lang: ["en"], format: "audio" }), ["S-R1"]);
  assert.deepEqual(ids({ lang: ["en"], format: "video" }), ["S-R2"]);
});

// ---------- withdrawal, sections, bounds, ambiguity, error boundary, Hebrew labels ----------

const wd = loadLib("withdraw");

test("withdrawal removes a resource from the projection, its counts, paths, search and pages", () => {
  const p = fixture();
  const out = wd.applyWithdrawals(p, new Set(["S-R1", "S-R6"]));
  assert.ok(!out.resources.some((r) => r.id === "S-R1" || r.id === "S-R6"));
  // Tanya's only resource is withdrawn: the work leaves with it.
  assert.ok(!out.works.some((w) => w.id === "S-W3"));
  assert.ok(out.works.some((w) => w.id === "S-W1"));
  const paths = loadLib("paths").libraryPathsFor(out);
  assert.ok(!paths.some((x) => x.includes("S-W3")));
  const v = wv.buildWorkView(out, out.works.find((w) => w.id === "S-W1"), { ref: "2a" });
  assert.ok(!v.ranked.some((c) => c.resource.id === "S-R1"));
  assert.equal(v.formatCounts.audio, v.ranked.filter((c) => c.resource.format === "audio").length);
  const idx = search.buildIndex(out.works);
  assert.deepEqual(search.searchWorks(idx, "Tanya"), []);
});

test("withdrawal keeps a base work that is still commented on, and refuses leftovers", () => {
  const p = fixture();
  // Withdraw every resource tied to Berachos itself; Rashi still comments on it.
  const ids = p.resources.filter((r) => r.associations.every((a) => a.workId === "S-W1")).map((r) => r.id);
  const out = wd.applyWithdrawals(p, new Set(ids));
  assert.deepEqual(val.validateProjection(out, { withdrawnIds: new Set(ids) }), []);
  assert.ok(out.works.some((w) => w.id === "S-W1"), "base work kept so the commentary stays valid");
  assert.ok(val.validateProjection(p, { withdrawnIds: new Set(["S-R1"]) }).some((e) => /withdrawn/.test(e)));
  assert.throws(() => wd.parseWithdrawals({ withdrawn: ["../x"] }));
  assert.equal(wd.applyWithdrawals(p, new Set()), p);
});

test("sections: a numeric work with separately numbered parts never mixes them", () => {
  const p = fixture();
  const w = p.works.find((x) => x.id === "S-W4");
  const none = wv.buildWorkView(p, w, { ref: "1:1" });
  assert.equal(none.refStatus, "choose-section");
  assert.deepEqual(plain(none.sections), ["Part One", "Part Two"]);
  const one = wv.buildWorkView(p, w, { ref: "1:1", sec: "Part One" });
  assert.deepEqual(one.byRelevance.exact.map((c) => c.resource.id), ["S-R9"]);
  assert.ok(one.byRelevance.related.some((c) => c.resource.id === "S-R10"), "the other part is only related");
  const bogus = wv.buildWorkView(p, w, { ref: "1:1", sec: "Part Three" });
  assert.equal(bogus.refStatus, "choose-section");
});

test("bounds: only supplied, verified bounds limit navigation; none are inferred", () => {
  const p = fixture();
  const b = berachos(p);
  assert.equal(wv.buildWorkView(p, b, { ref: "65a" }).refStatus, "out-of-range");
  assert.equal(wv.buildWorkView(p, b, { ref: "64b" }).refStatus, "out-of-range");
  const last = wv.buildWorkView(p, b, { ref: "64a" });
  assert.equal(last.refStatus, "results");
  assert.equal(last.sequence.next, null, "no link to a nonexistent amud");
  assert.equal(last.sequence.previous, "63b");
  const s = p.works.find((x) => x.id === "S-W4");
  assert.equal(wv.buildWorkView(p, s, { ref: "6", sec: "Part One" }).refStatus, "out-of-range");
  assert.equal(wv.buildWorkView(p, s, { ref: "5", sec: "Part One" }).sequence.next, null);
  // No bounds on the work: no upper claim.
  const noB = { ...b, bounds: undefined };
  assert.equal(wv.buildWorkView(p, noB, { ref: "99a" }).refStatus, "results");
  assert.ok(val.validateProjection({ ...p, works: [{ ...b, bounds: { lastDaf: 0 } }, ...p.works.slice(1)] }).some((e) => /bounds/.test(e)));
});

test("Mishnah vs Bavli: a bare number or perek offers both works and guesses neither", () => {
  const p = clone(synthetic);
  p.works.push({ id: "S-W5", title: "Mishnah Berachos", hebrewTitle: "משנה ברכות", category: "Mishnah", collection: null, author: null, scheme: "numeric", aliases: ["Berachos"], order: 5 });
  const idx = search.buildIndex(p.works);
  const bare = search.searchWithReference(idx, "Berachos 2");
  assert.equal(bare.reference, null);
  assert.deepEqual(bare.ambiguous.options.map((o) => [o.work.id, o.ref]).sort(), [["S-W1", "2"], ["S-W5", "2"]]);
  const perek = search.searchWithReference(idx, "Berachos perek 3");
  assert.deepEqual(perek.ambiguous.options.map((o) => [o.work.id, o.ref]).sort(), [["S-W1", "perek 3"], ["S-W5", "3"]]);
  assert.equal(search.searchWithReference(idx, "Berachos 2a").reference.work.id, "S-W1");
  assert.equal(search.searchWithReference(idx, "Berachos 1:1").reference.work.id, "S-W5");
});

test("Hebrew display: daf and amud as Hebrew numerals in the Hebrew locale only", () => {
  assert.equal(view.refLabel("2b", "he", "bavli"), "ב׳ ע״ב");
  assert.equal(view.refLabel("16a", "he", "bavli"), "ט״ז ע״א");
  assert.equal(view.refLabel("2b", "en", "bavli"), "2b");
  assert.equal(view.refLabel("3:2", "he", "numeric"), "3:2");
});

test("error boundary exists and its wording is distinct from the empty state in all locales", () => {
  assert.ok(existsSync(join(root, "src/app/[locale]/library/error.tsx")));
  const d = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
  for (const l of ["en", "he", "fr", "es"]) {
    for (const k of ["errT", "errB", "retry", "ambWT", "ambWB", "secT", "secB", "outRange"]) assert.ok(d[l].Library[k], `${l}.${k}`);
    assert.notEqual(d[l].Library.errB, d[l].Library.noneB);
  }
});

test("real data: Tanya sections are kept apart (skipped without the private projection)", { skip: !existsSync(new URL("../src/content/library/private/projection.json", import.meta.url)) }, () => {
  const p = JSON.parse(readFileSync(new URL("../src/content/library/private/projection.json", import.meta.url), "utf8"));
  const tanya = p.works.find((w) => w.id === "W0140");
  assert.deepEqual(tanya.sections, ["Likutei Amarim", "Shaar Hayichud Vehaemunah", "Iggeres Hateshuvah"]);
  assert.equal(tanya.subunits, "portion");
  const ids = (v, k) => v.byRelevance[k].map((c) => c.resource.id).sort();
  // Chapter 1 portion 1 of Likutei Amarim: R0011/R0012 are approved for exactly this.
  const por = wv.buildWorkView(p, tanya, { ref: "1 portion 1", sec: "Likutei Amarim" });
  assert.deepEqual(ids(por, "exact"), ["R0011", "R0012"]);
  assert.ok(ids(por, "partial").includes("R0064"), "a whole-chapter lesson covers the portion as part of more");
  assert.ok(!ids(por, "exact").includes("R0016") && !ids(por, "exact").includes("R0017"));
  const ch = wv.buildWorkView(p, tanya, { ref: "1", sec: "Likutei Amarim" });
  assert.ok(!ids(ch, "exact").some((x) => ["R0011", "R0012"].includes(x)));
  assert.ok(ids(ch, "partial").includes("R0011"));
  assert.equal(wv.buildWorkView(p, tanya, { ref: "1:1", sec: "Likutei Amarim" }).refStatus, "unreadable");
  const por2 = wv.buildWorkView(p, tanya, { ref: "1 portion 2", sec: "Likutei Amarim" });
  assert.ok(!ids(por2, "exact").length && !ids(por2, "partial").includes("R0011"));
  assert.equal(wv.buildWorkView(p, tanya, { ref: "1" }).refStatus, "choose-section");
  assert.equal(wv.buildWorkView(p, tanya, {}).sections.length, 3);
  assert.equal(p.works.find((w) => w.id === "W0140").bounds, undefined, "no bounds invented beyond the verified evidence (Tanya has none)");
});

// ---------- approved design/behaviour round: portions, pathways, binding, hero, real-data cases ----------

import { IntlMessageFormat } from "intl-messageformat";

test("hero titles: short Hebrew name large, series as kicker, identity kept; odd shapes shown whole", () => {
  const h = view.heroTitles({ title: "Talmud Bavli: Berachos", hebrewTitle: "תלמוד בבלי — ברכות" });
  assert.deepEqual(plain(h), { kicker: { he: "תלמוד בבלי", en: "Talmud Bavli" }, primary: "ברכות", secondary: "Berachos" });
  assert.deepEqual(plain(view.heroTitles({ title: "Tanya", hebrewTitle: "תניא" })), { kicker: null, primary: "תניא", secondary: "Tanya" });
  assert.deepEqual(plain(view.heroTitles({ title: "Plain", hebrewTitle: null })), { kicker: null, primary: "Plain", secondary: null });
});

test("no Next without a verified bound; Previous stops at the true start", () => {
  const p = fixture();
  const noB = { ...berachos(p), bounds: undefined };
  const v = wv.buildWorkView(p, noB, { ref: "2b" });
  assert.equal(v.sequence.next, null);
  assert.equal(v.sequence.previous, "2a");
  assert.equal(wv.buildWorkView(p, noB, { ref: "2a" }).sequence.previous, null);
});

test("portion input: chapter or chapter+portion; a colon is refused; portion is its own identity", () => {
  assert.deepEqual(plain(ref.parsePortionInput("3")), { kind: "numeric", parts: [3] });
  assert.deepEqual(plain(ref.parsePortionInput("3 portion 2")), { kind: "numeric", parts: [3], portion: 2 });
  assert.deepEqual(plain(ref.parsePortionInput("3p2")), { kind: "numeric", parts: [3], portion: 2 });
  assert.equal(ref.parsePortionInput("3:2").kind, "unsupported");
  const exact = cls.scopeRelevance({ scheme: "numeric", from: [1], to: [1], portion: 1 }, { scheme: "numeric", workId: "x", parts: [1], portion: 1 });
  assert.equal(exact, "exact");
  assert.equal(cls.scopeRelevance({ scheme: "numeric", from: [1], to: [1], portion: 1 }, { scheme: "numeric", workId: "x", parts: [1] }), "partial");
  assert.equal(cls.scopeRelevance({ scheme: "numeric", from: [1], to: [1], portion: 1 }, { scheme: "numeric", workId: "x", parts: [1], portion: 2 }), null);
  assert.equal(cls.scopeRelevance({ scheme: "numeric", from: [1], to: [1], portion: 1 }, { scheme: "numeric", workId: "x", parts: [2], portion: 1 }), null);
  assert.equal(cls.scopeRelevance({ scheme: "numeric", from: [1], to: [1] }, { scheme: "numeric", workId: "x", parts: [1], portion: 1 }), "partial");
});

test("portion input: invisible direction marks are ignored, other text is still refused", () => {
  const want = { kind: "numeric", parts: [3], portion: 2 };
  for (const s of ["\u200f3 חלק 2", "3 \u200fחלק\u200e 2", "\u202b3 חלק 2\u202c", "\u20673 חלק 2\u2069", "\u061c3 porción 2", "3 portion 2\u200f"]) {
    assert.deepEqual(plain(ref.parsePortionInput(s)), want, JSON.stringify(s));
  }
  assert.deepEqual(plain(ref.parsePortionInput("\u200f3\u200f")), { kind: "numeric", parts: [3] });
  assert.deepEqual(plain(ref.parsePortionInput("3 \u200f")), { kind: "numeric", parts: [3] });
  for (const s of ["\u200f", "3 חלק", "3 חלק 0", "3:2", "x3 חלק 2", "3 חלק 2 4"]) {
    assert.equal(ref.parsePortionInput(s).kind, "unsupported", JSON.stringify(s));
  }
});

const pathwaysOf = (p) => loadLib("paths").libraryPathsFor(p).filter((x) => x.includes("pathway"));
test("pathways: required resources decide visibility; optional ones only drop their own link", () => {
  const p = fixture();
  assert.deepEqual(val.validateProjection(p), []);
  assert.deepEqual(pathwaysOf(p), ["/library/pathway/S-P1"]);
  // S-R3 and S-R2 are optional: withdrawing them keeps the pathway, minus those links.
  const out = wd.applyWithdrawals(p, new Set(["S-R3", "S-R2"]));
  assert.equal(out.pathways.length, 1);
  assert.deepEqual(plain(out.pathways[0].steps.map((s) => s.optional)), [[], [], [], []]);
  assert.deepEqual(val.validateProjection(out), []);
  // S-R1 and S-R4 are required: losing either hides the whole pathway, everywhere.
  for (const id of ["S-R1", "S-R4"]) {
    const gone = wd.applyWithdrawals(p, new Set([id]));
    assert.deepEqual(gone.pathways, [], id);
    assert.deepEqual(pathwaysOf(gone), [], id);
    assert.deepEqual(val.validateProjection(gone), [], id);
  }
});
test("pathway steps: no-resource steps need an instruction; repeats across steps are fine, within a step are not", () => {
  const p = fixture();
  assert.deepEqual(plain(p.pathways[0].steps.map((s) => s.required.length + s.optional.length)), [1, 2, 0, 2]);
  assert.equal(p.pathways[0].steps[0].required[0], p.pathways[0].steps[3].required[0], "same resource in two different steps");
  const errs = (mutate) => { const q = clone(p); mutate(q.pathways[0]); return val.validateProjection(q); };
  assert.ok(errs((pw) => { pw.steps[2].activity = undefined; }).some((e) => /without resources needs an activity/.test(e)));
  assert.ok(errs((pw) => { pw.steps[1].optional.push("S-R1"); }).some((e) => /duplicate resource within the step/.test(e)));
  assert.ok(errs((pw) => { pw.steps[1].required.push("S-R1"); }).some((e) => /duplicate resource within the step/.test(e)));
  assert.ok(errs((pw) => { pw.steps[1].optional.push("NOPE"); }).some((e) => /unknown resource NOPE/.test(e)));
  assert.ok(errs((pw) => { pw.steps = [pw.steps[2], pw.steps[2]]; }).some((e) => /at least one required resource/.test(e)));
  assert.ok(errs((pw) => { pw.steps = [pw.steps[0]]; }).some((e) => /2 to 30 steps/.test(e)));
  assert.ok(errs((pw) => { pw.minutes = [30, 10]; }).some((e) => /invalid duration/.test(e)));
  assert.ok(errs((pw) => { pw.steps[0].kind = "Bad Kind!"; }).some((e) => /invalid kind/.test(e)));
  assert.deepEqual(errs((pw) => { pw.steps[2].kind = "chavrusa"; pw.minutes = 30; }), [], "future step kinds and a single duration are allowed");
});
test("withdrawing the last required resource of a step that has an instruction still hides the pathway; a hollow step is never shown", () => {
  const p = fixture();
  p.pathways[0].steps[3].activity = undefined;
  const out = wd.applyWithdrawals(p, new Set(["S-R2"]));
  assert.equal(out.pathways.length, 1, "step 4 still has its required resource");
  const q = fixture();
  q.pathways[0].steps[1] = { required: [], optional: ["S-R3"] };
  q.pathways[0].steps[2] = { required: [], optional: ["S-R2"] };
  const hollow = wd.applyWithdrawals(q, new Set(["S-R3"]));
  assert.deepEqual(hollow.pathways, [], "a step left with nothing to show hides the pathway");
});

test("release binding: a replaced URL or widened scope is refused until approved afresh", () => {
  const p = clone(synthetic);
  p.release = { manifestId: "m", authorizedBy: "owner", authorizedOn: "2026-01-01", bindings: Object.fromEntries(p.resources.map((r) => [r.id, val.bindingOf(r)])) };
  assert.deepEqual(val.validateProjection(p, { requireRelease: true }), []);
  const swapped = clone(p);
  swapped.resources[0].url = "https://example.org/replacement";
  assert.ok(val.validateProjection(swapped, { requireRelease: true }).some((e) => /R?S-R1.*changed since release approval/.test(e) || /S-R1: changed/.test(e)));
  const widened = clone(p);
  widened.resources[0].associations[0].scope.to = { daf: 13, amud: "a" };
  assert.ok(val.validateProjection(widened, { requireRelease: true }).some((e) => /changed since release approval/.test(e)));
  const added = clone(p);
  added.resources.push({ ...clone(p.resources[0]), id: "S-NEW", url: "https://example.org/new" });
  assert.ok(val.validateProjection(added, { requireRelease: true }).some((e) => /S-NEW: not approved/.test(e)));
  const reorder = clone(p);
  reorder.resources[0].order = 99;
  assert.deepEqual(val.validateProjection(reorder, { requireRelease: true }), [], "editorial order is not part of the approval");
});

test("localized reference examples in every placeholder are accepted by the parser", () => {
  const d = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
  const bavli = { en: ["2a", "13a", "ב׳ ע״א"], he: ["ב׳ ע״א", "2a"], fr: ["2a", "13a", "ב׳ ע״א"], es: ["2a", "13a", "ב׳ ע״א"] };
  const portion = { en: ["3", "3 portion 2"], he: ["3", "3 חלק 2"], fr: ["3", "3 portion 2"], es: ["3", "3 porción 2"] };
  for (const l of ["en", "he", "fr", "es"]) {
    for (const x of bavli[l]) {
      assert.ok(d[l].Library.jumpPh.includes(x), l + " jumpPh shows " + x);
      assert.equal(ref.parseReferenceInput(x).kind, "daf", l + " " + x);
    }
    for (const x of portion[l]) {
      assert.ok(d[l].Library.jumpPhPortion.includes(x), l + " jumpPhPortion shows " + x);
      assert.equal(ref.parsePortionInput(x).kind, "numeric", l + " " + x);
    }
    for (const x of ["3", "3:2"]) {
      assert.ok(d[l].Library.jumpPhNum.includes(x), l + " jumpPhNum shows " + x);
      assert.equal(ref.parseNumericInput(x).kind, "numeric", l + " " + x);
    }
  }
});

test("approved plural wording renders for 0, 1, 2 and 5 in all four locales", () => {
  const d = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
  const expect = {
    en: ["0 Sefarim", "1 Sefer", "2 Sefarim", "5 Sefarim"],
    he: ["0 ספרים", "ספר אחד", "שני ספרים", "5 ספרים"],
    fr: ["0 Sefarim", "1 Sefer", "2 Sefarim", "5 Sefarim"],
    es: ["0 Sefarim", "1 Sefer", "2 Sefarim", "5 Sefarim"],
  };
  for (const l of ["en", "he", "fr", "es"]) {
    const got = [0, 1, 2, 5].map((count) => new IntlMessageFormat(d[l].Library.sefCount, l).format({ count }));
    assert.deepEqual(got, expect[l], l);
    for (const count of [0, 1, 2, 5]) assert.ok(new IntlMessageFormat(d[l].Library.resCount, l).format({ count }), `${l} resCount ${count}`);
  }
});

// Real-data reference cases and the Mechilta split (skipped without the private projection).
const realFile = new URL("../src/content/library/private/projection.json", import.meta.url);
const real = existsSync(realFile) ? JSON.parse(readFileSync(realFile, "utf8")) : null;
const realOpts = { skip: !real };
const realView = (workId, q) => wv.buildWorkView(real, real.works.find((w) => w.id === workId), q);
const cls_ids = (v, k) => v.byRelevance[k].map((c) => c.resource.id).sort();

test("real REF08: Basar Bechalav R0338 is Partial only, on W0178 only", realOpts, () => {
  const v = realView("W0178", { ref: "87:6" });
  assert.ok(cls_ids(v, "partial").includes("R0338") && !cls_ids(v, "exact").includes("R0338"));
  assert.ok(!real.resources.find((r) => r.id === "R0338").associations.some((a) => a.workId === "W0143"));
});
test("real REF09: R0337 covers part of a range, never the whole daf", realOpts, () => {
  const v = realView("W0112", { ref: "108a" });
  assert.ok(cls_ids(v, "partial").includes("R0337") && !cls_ids(v, "exact").includes("R0337"));
});
test("real REF10/11/12/13: series, unparsed, held and replaced destinations never read as Exact", realOpts, () => {
  const privateHeld = existsSync(new URL("../src/content/library/private/held-ids.json", import.meta.url)) ? JSON.parse(readFileSync(new URL("../src/content/library/private/held-ids.json", import.meta.url), "utf8")) : [];
  assert.ok(!real.resources.some((r) => privateHeld.includes(r.id)), "held or excluded");
  const r311 = real.resources.find((r) => r.id === "R0311");
  assert.ok(r311.associations.every((a) => a.relationship === "related_series" && !a.scope));
  assert.equal(real.resources.find((r) => r.id === "R0039").associations[0].scope.scheme, "unparsed");
  assert.equal(real.resources.find((r) => r.id === "R0041").associations[0].relationship, "related_series");
});
test("real REF14: Sifrei R0349 is Devarim only and never stands for all of Sifrei", realOpts, () => {
  const w = real.works.find((x) => x.id === "W0201");
  assert.deepEqual(w.sections, ["Devarim"]);
  assert.equal(realView("W0201", { ref: "1" }).refStatus, "choose-section");
  assert.deepEqual(cls_ids(realView("W0201", { ref: "1", sec: "Devarim" }), "exact"), ["R0349"]);
});
test("real DELTA-02: Mechilta split; R0348 exact only for Yishmael Shabbata 1:8", realOpts, () => {
  assert.ok(!real.works.some((w) => w.id === "W0199"), "unapproved parent absent");
  const y = real.works.find((w) => w.id === "W0209");
  assert.deepEqual(y.sections, ["Tractate Shabbata"]);
  assert.deepEqual(cls_ids(realView("W0209", { ref: "1:8", sec: "Tractate Shabbata" }), "exact"), ["R0348"]);
  const s = real.works.find((w) => w.id === "W0210");
  assert.equal(s.scheme, null);
  assert.ok(!real.resources.filter((r) => r.associations.some((a) => a.workId === "W0210")).some((r) => r.associations.some((a) => a.scope && a.scope.scheme !== "unparsed")));
});

// The private editorial register is never in the repository: point LIBRARY_REGISTER_FILE at it to run this check locally.
const regFile = process.env.LIBRARY_REGISTER_FILE ?? "";
test("real replacements: original destinations are absent; each replacement is its own approved listing", { skip: !real || !regFile || !existsSync(regFile) }, () => {
  const reg = JSON.parse(readFileSync(regFile, "utf8"));
  const approved = new Map(reg.approved_listings.filter((l) => l.editorial_status === "approved_for_future_listing").map((l) => [l.listing_id, l]));
  for (const d of reg.replacement_and_original_destination_dispositions) {
    assert.ok(!real.resources.some((r) => r.url === d.original_destination), `original still present: ${d.source_resource_id}`);
    d.replacement_listing_ids.forEach((id, i) => {
      assert.ok(approved.has(id), `${id} not independently approved`);
      const r = real.resources.find((x) => x.id === id);
      assert.ok(r, `${id} missing from projection`);
      assert.equal(r.url, d.replacement_destinations[i]);
    });
  }
});

test("real REF03: Mishnah Berachos 1:1 exact is R0007 only; R0008 (unparsed) is never exact", realOpts, () => {
  const w = real.works.find((x) => x.id === "W0040");
  assert.equal(w.scheme, "numeric");
  const v = realView("W0040", { ref: "1:1" });
  assert.deepEqual(cls_ids(v, "exact"), ["R0007"]);
  assert.ok(!cls_ids(v, "partial").includes("R0008"));
  assert.ok([...cls_ids(v, "related"), ...cls_ids(v, "discovery")].includes("R0008") || real.resources.find((r) => r.id === "R0008").associations[0].scope.scheme === "unparsed");
  assert.deepEqual(cls_ids(realView("W0040", { ref: "1:2" }), "exact"), []);
});
test("real REF11: Shaar Habitachon parent has no reference scheme; R0039 and R0041 never exact", realOpts, () => {
  const w = real.works.find((x) => x.id === "W0208");
  assert.equal(w.scheme, null);
  const v = realView("W0208", {});
  assert.deepEqual(cls_ids(v, "exact"), []);
  assert.deepEqual(cls_ids(v, "partial"), []);
  const by = Object.fromEntries(v.ranked.map((c) => [c.resource.id, c.relevance]));
  assert.equal(by.R0039, "related");
  assert.equal(by.R0041, "related");
  assert.ok(v.ranked.every((c) => c.relevance === "related" || c.relevance === "discovery"));
});
test("real R0270: approved for Kitzur 1:1 only, never an entire-work or neighbouring link", realOpts, () => {
  const r = real.resources.find((x) => x.id === "R0270");
  assert.equal(r.associations.length, 1);
  assert.deepEqual(plain(r.associations[0].scope), { scheme: "numeric", from: [1, 1], to: [1, 1] });
  assert.equal(r.associations[0].workId, "W0179");
  assert.deepEqual(cls_ids(realView("W0179", { ref: "1:1" }), "exact"), ["R0270"]);
  for (const q of ["1:2", "2:1", "2"]) assert.ok(!Object.values(realView("W0179", { ref: q }).byRelevance).flat().some((c) => c.resource.id === "R0270" && c.relevance === "exact"), q);
  assert.ok(!cls_ids(realView("W0179", { ref: "1" }), "exact").includes("R0270"), "a siman-level ask is not exactly answered by one paragraph");
  assert.ok(!cls_ids(realView("W0179", {}), "exact").includes("R0270"));
});

// ---------- verified Bavli extents: each masechta, lower and upper bound tested independently ----------

const amud = (i) => `${Math.floor(i / 2)}${i % 2 ? "b" : "a"}`;
const idxOf = (daf, a) => daf * 2 + (a === "b" ? 1 : 0);
function boundCases(work, b) {
  const first = idxOf(b.firstDaf, b.firstAmud), last = idxOf(b.lastDaf, b.lastAmud);
  return { first, last, below: amud(first - 1), above: amud(last + 1), firstKey: amud(first), lastKey: amud(last) };
}
function checkExtent(vw, work, b, label) {
  const c = boundCases(work, b);
  const first = vw(work, { ref: c.firstKey }), last = vw(work, { ref: c.lastKey });
  assert.equal(first.refStatus, "results", `${label}: first amud ${c.firstKey} is valid`);
  assert.equal(first.sequence.previous, null, `${label}: nothing before ${c.firstKey}`);
  if (c.last > c.first) assert.equal(first.sequence.next, amud(c.first + 1), `${label}: next from ${c.firstKey}`);
  assert.equal(last.refStatus, "results", `${label}: last amud ${c.lastKey} is valid`);
  assert.equal(last.sequence.next, null, `${label}: nothing after ${c.lastKey}`);
  if (c.last > c.first) assert.equal(last.sequence.previous, amud(c.last - 1), `${label}: previous from ${c.lastKey}`);
  // Lower and upper invalid neighbours are tested independently of each other.
  const below = vw(work, { ref: c.below }), above = vw(work, { ref: c.above });
  // Below 2a the input itself is unreadable (no such amud); otherwise it is a well-formed but out-of-range reference.
  if (c.first - 1 < 4) assert.notEqual(below.refStatus, "results", `${label}: ${c.below} is below the start`);
  else assert.equal(below.refStatus, "out-of-range", `${label}: ${c.below} is below the start`);
  assert.equal(above.refStatus, "out-of-range", `${label}: ${c.above} is above the end`);
  for (const v of [below, above]) assert.equal(v.ranked.length === 0 || v.byRelevance.exact.length === 0, true);
  assert.notEqual(vw(work, { ref: "1a" }).refStatus, "results", `${label}: 1a never exists`);
  // The extent must not depend on the amud typed: the other amud of the boundary daf obeys the same rule.
  if (b.firstAmud === "b") assert.equal(vw(work, { ref: `${b.firstDaf}a` }).refStatus, "out-of-range", `${label}: ${b.firstDaf}a precedes the start`);
  if (b.lastAmud === "a") assert.equal(vw(work, { ref: `${b.lastDaf}b` }).refStatus, "out-of-range", `${label}: ${b.lastDaf}b follows the end`);
}

test("extent rules hold for a synthetic work starting at b and ending at a (Tamid-like) and for a 2a start", () => {
  for (const b of [{ firstDaf: 25, firstAmud: "b", lastDaf: 33, lastAmud: "b" }, { firstDaf: 2, firstAmud: "a", lastDaf: 64, lastAmud: "a" }, { firstDaf: 2, firstAmud: "a", lastDaf: 142, lastAmud: "a" }]) {
    const p = clone(synthetic);
    const w = p.works.find((x) => x.id === "S-W1");
    w.bounds = b;
    assert.deepEqual(val.validateProjection(p), []);
    checkExtent((work, q) => wv.buildWorkView(p, work, q), w, b, JSON.stringify(b));
  }
  const bad = clone(synthetic);
  bad.works[0].bounds = { firstDaf: 30, firstAmud: "a", lastDaf: 20, lastAmud: "a" };
  assert.ok(val.validateProjection(bad).some((e) => /start after they end/.test(e)));
  bad.works[0].bounds = { firstDaf: 1, firstAmud: "a" };
  assert.ok(val.validateProjection(bad).some((e) => /invalid bounds/.test(e)));
});

test("a valid reference is not the same as coverage: inside the extent with no resources is not out of range", () => {
  const p = clone(synthetic);
  p.works.find((x) => x.id === "S-W1").bounds = { firstDaf: 25, firstAmud: "b", lastDaf: 33, lastAmud: "b" };
  const v = wv.buildWorkView(p, p.works.find((x) => x.id === "S-W1"), { ref: "30a" });
  assert.equal(v.refStatus, "results");
  assert.equal(v.byRelevance.exact.length, 0);
  assert.equal(v.refKey, "30a");
});

const boundsFile = new URL("../src/content/library/private/bounds.json", import.meta.url);
const evidence = existsSync(boundsFile) ? JSON.parse(readFileSync(boundsFile, "utf8")) : null;
test("real verified extents (Dot): Berakhot 2a-64a, Chullin 2a-142a, Tamid 25b-33b, each end tested alone", { skip: !real || !evidence }, () => {
  const want = { W0041: [2, "a", 64, "a"], W0112: [2, "a", 142, "a"], W0124: [25, "b", 33, "b"] };
  for (const [id, [fd, fa, ld, la]] of Object.entries(want)) {
    const w = real.works.find((x) => x.id === id);
    assert.deepEqual(plain(w.bounds), { firstDaf: fd, firstAmud: fa, lastDaf: ld, lastAmud: la }, id);
    checkExtent((work, q) => wv.buildWorkView(real, work, q), w, w.bounds, w.title);
  }
  const tamid = real.works.find((x) => x.id === "W0124");
  assert.equal(wv.buildWorkView(real, tamid, { ref: "2a" }).refStatus, "out-of-range", "Tamid does not begin at 2a");
  assert.equal(wv.buildWorkView(real, tamid, { ref: "25a" }).refStatus, "out-of-range");
  assert.equal(wv.buildWorkView(real, tamid, { ref: "25b" }).refStatus, "results");
  assert.equal(wv.buildWorkView(real, tamid, { ref: "34a" }).refStatus, "out-of-range");
  // Works without verified extents offer no Next, and the old 2a floor still applies.
  const other = real.works.find((x) => x.scheme === "bavli" && !x.bounds);
  assert.equal(wv.buildWorkView(real, other, { ref: "2b" }).sequence.next, null);
});

test("real: structured associations are authoritative over IDs mentioned in scope text (R0292-A/B stale; R0039 names its legitimate parent W0191)", { skip: !real || !existsSync(regFile) }, () => {
  const reg = JSON.parse(readFileSync(regFile, "utf8"));
  const workIdsOf = (id) => real.resources.find((r) => r.id === id)?.associations.map((a) => a.workId).sort();
  for (const l of reg.approved_listings.filter((x) => ["R0292-A", "R0292-B", "R0039"].includes(x.listing_id))) {
    assert.deepEqual(workIdsOf(l.listing_id), l.work_associations.map((a) => a.work_id).sort(), l.listing_id);
  }
  assert.deepEqual(workIdsOf("R0292-A"), ["W0209"]);
  assert.deepEqual(workIdsOf("R0292-B"), ["W0210"]);
  assert.deepEqual(workIdsOf("R0039"), ["W0208"]);
});
test("real: commentary at the same base reference stays a distinct, unparsed listing (R0008, R0346)", { skip: !real }, () => {
  const r8 = real.resources.find((r) => r.id === "R0008"), r346 = real.resources.find((r) => r.id === "R0346");
  assert.equal(r8.associations[0].workId, "W0040");
  assert.equal(r346.associations[0].workId, "W0189");
  assert.notEqual(r8.url, r346.url);
  for (const r of [r8, r346]) {
    assert.equal(r.associations[0].scope.scheme, "unparsed");
    assert.equal(r.language, null, "no language is inferred from the interface or the work");
  }
  assert.ok(!cls_ids(realView("W0040", { ref: "1:1" }), "exact").some((id) => id === "R0008" || id === "R0346"));
});

// ---------- Mefarshim: commentary links, own identity kept, never base coverage ----------

const mishnah = (p) => p.works.find((w) => w.id === "S-W8");
const mView = (p, q) => wv.buildWorkView(p, mishnah(p), q);
const mIds = (v) => v.mefarshim.map((m) => m.resource.id);

test("Mefarshim: commentary on the selected passage appears in its own section, never as Exact or Partial base coverage", () => {
  const p = clone(synthetic);
  const v = mView(p, { ref: "1:1" });
  assert.deepEqual(mIds(v), ["S-R17", "S-R18"], "both commentators, ordered by commentator, then editorial order");
  assert.deepEqual(plain(v.mefarshim.map((m) => m.commentator)), ["Commentator A", "Commentator B"]);
  assert.deepEqual(v.byRelevance.exact.map((c) => c.resource.id), ["S-R16"], "only the base text is exact");
  const everyBase = Object.values(v.byRelevance).flat().map((c) => c.resource.id);
  for (const id of ["S-R17", "S-R18", "S-R19"]) assert.ok(!everyBase.includes(id), id + " is not base-text coverage in any class");
  assert.equal(v.formatCounts.all, 1, "commentary is not counted with the base text");
  assert.ok(v.mefarshim.every((m) => m.covers === "same"));
});

test("Mefarshim: own work identity is kept, and one resource is neither moved nor duplicated", () => {
  const p = clone(synthetic);
  const r18 = p.resources.find((r) => r.id === "S-R18");
  assert.equal(r18.associations.length, 1);
  assert.equal(r18.associations[0].workId, "S-W9", "keeps its own work identity");
  assert.equal(r18.associations[0].commentary.baseWorkId, "S-W8", "and names the base it explains");
  assert.equal(p.resources.filter((r) => r.id === "S-R18").length, 1);
  // On its own work's page it is an ordinary listing; on the base page it is Mefarshim only.
  const own = wv.buildWorkView(p, p.works.find((w) => w.id === "S-W9"), {});
  assert.deepEqual(own.ranked.map((c) => c.resource.id), ["S-R18"]);
  assert.ok(!mIds(mView(p, {})).length, "no passage selected: no Mefarshim section");
});

test("Mefarshim: reference matching is exact on the passage and never expands the commentary's scope", () => {
  const p = clone(synthetic);
  assert.deepEqual(mIds(mView(p, { ref: "1:2" })), [], "a different passage shows nothing");
  assert.deepEqual(mIds(mView(p, { ref: "2:1" })), ["S-R19", "S-R21"], "2:1 commentary, then the whole-chapter commentary that also covers it");
  assert.deepEqual(mIds(mView(p, { ref: "1:2" })), [], "commentary on other chapters or passages never appears");
  const chapter = mView(p, { ref: "1" });
  assert.deepEqual(mIds(chapter), ["S-R17", "S-R18"], "a chapter ask shows commentary on a passage inside it");
  assert.ok(chapter.mefarshim.every((m) => m.covers === "narrower"), "commentary on one passage inside the asked chapter is narrower than the request");
  assert.deepEqual(mIds(mView(p, { ref: "3" })), []);
  // Commentary scope is never widened by the association scope: the unparsed own scope does nothing.
  assert.deepEqual(plain(p.resources.find((r) => r.id === "S-R17").associations[0].scope), { scheme: "unparsed" });
});

test("Mefarshim: format and language filters apply; unverified language never matches a named language", () => {
  const p = clone(synthetic);
  p.resources.find((r) => r.id === "S-R17").languages = ["he", "en"];
  assert.deepEqual(mIds(mView(p, { ref: "1:1", lang: ["en"] })), ["S-R17"]);
  assert.deepEqual(mIds(mView(p, { ref: "1:1", lang: ["fr"] })), []);
  assert.deepEqual(mIds(mView(p, { ref: "1:1", format: "audio" })), []);
});

test("Mefarshim: the link is validated (structured, same scheme as the base, named, safe) and survives withdrawals", () => {
  const p = clone(synthetic);
  assert.deepEqual(val.validateProjection(p), []);
  const bad = (mutate) => { const q = clone(p); mutate(q.resources.find((r) => r.id === "S-R17").associations[0].commentary); return val.validateProjection(q); };
  assert.ok(bad((c) => { c.baseWorkId = "NOPE"; }).some((e) => /unknown base work/.test(e)));
  assert.ok(bad((c) => { c.baseScope = { scheme: "unparsed" }; }).some((e) => /structured base reference/.test(e)));
  assert.ok(bad((c) => { c.baseScope = { scheme: "bavli", from: { daf: 2, amud: "a" }, to: { daf: 2, amud: "a" } }; }).some((e) => /base work's scheme/.test(e)));
  assert.ok(bad((c) => { c.commentator = ""; }).some((e) => /commentator name/.test(e)));
  assert.ok(bad((c) => { c.evidenceUrl = "http://insecure.example"; }).some((e) => /safe https URL/.test(e)));
  // Withdrawing the base text must not strand the commentary's base work.
  const out = wd.applyWithdrawals(p, new Set(["S-R16"]));
  assert.ok(out.works.some((w) => w.id === "S-W8"));
  assert.deepEqual(val.validateProjection(out), []);
  assert.deepEqual(mIds(wv.buildWorkView(out, mishnah(out), { ref: "1:1" })), ["S-R17", "S-R18"]);
});

test("generic parent-child works: valid parent, no self or cycle, no inherited coverage", () => {
  const p = clone(synthetic);
  assert.deepEqual(val.validateProjection(p), []);
  const child = p.works.find((w) => w.id === "S-W10");
  assert.equal(child.parentWorkId, "S-W8");
  const q = clone(p);
  q.works.find((w) => w.id === "S-W10").parentWorkId = "S-W10";
  assert.ok(val.validateProjection(q).some((e) => /invalid parent/.test(e)));
  q.works.find((w) => w.id === "S-W10").parentWorkId = "NOPE";
  assert.ok(val.validateProjection(q).some((e) => /invalid parent/.test(e)));
  const cyc = clone(p);
  cyc.works.find((w) => w.id === "S-W8").parentWorkId = "S-W10";
  assert.ok(val.validateProjection(cyc).some((e) => /parent cycle/.test(e)));
  assert.deepEqual(wv.buildWorkView(p, mishnah(p), { ref: "1:1" }).byRelevance.exact.map((c) => c.resource.id), ["S-R16"], "a child's resources never become the parent's coverage");
  const out = wd.applyWithdrawals(p, new Set(["S-R16", "S-R17", "S-R18", "S-R19"]));
  assert.ok(out.works.some((w) => w.id === "S-W8"), "the parent stays while a child exists");
});

test("scoped language sets: facets and filters use them, and nothing else inherits them", () => {
  const p = clone(synthetic);
  const r = p.resources.find((x) => x.id === "S-R1");
  r.languages = ["he", "en"];
  assert.deepEqual(val.validateProjection(p), []);
  assert.deepEqual(plain(lang.languageFacets([r, p.resources.find((x) => x.id === "S-R3")])), [{ code: "en", count: 1 }, { code: "he", count: 1 }]);
  const all = cls.classifyResources([r, p.resources.find((x) => x.id === "S-R3")], bavli(2, "a"));
  assert.deepEqual(lang.filterByLanguage(all, ["en"]).map((c) => c.resource.id), ["S-R1"], "only the resource with evidence matches");
  assert.deepEqual(lang.filterByLanguage(all, ["he"]).map((c) => c.resource.id), ["S-R1"]);
  const bad = clone(p);
  bad.resources.find((x) => x.id === "S-R1").languages = ["he", "he"];
  assert.ok(val.validateProjection(bad).some((e) => /invalid language set/.test(e)));
  bad.resources.find((x) => x.id === "S-R1").languages = ["english"];
  assert.ok(val.validateProjection(bad).some((e) => /invalid language set/.test(e)));
  // A language change after release approval is a change to the resource: it must be approved afresh.
  assert.notEqual(val.bindingOf(r), val.bindingOf({ ...r, languages: ["he"] }));
});

test("real Mefarshim: R0008 and R0346 listed separately on Mishnah Berachos 1:1, never base coverage", realOpts, () => {
  const v = realView("W0040", { ref: "1:1" });
  assert.deepEqual(plain(v.mefarshim.map((m) => [m.resource.id, m.commentator, m.association.workId])), [["R0008", "Bartenura", "W0040"], ["R0346", "Rambam", "W0189"]]);
  assert.deepEqual(cls_ids(v, "exact"), ["R0007"]);
  for (const k of ["exact", "partial", "related", "discovery"]) assert.ok(!cls_ids(v, k).some((id) => ["R0008", "R0346"].includes(id)), k);
  assert.deepEqual(plain(real.resources.find((r) => r.id === "R0346").associations.map((a) => a.workId)), ["W0189"], "R0346 keeps its own work identity, not moved, not duplicated");
  assert.equal(real.resources.filter((r) => r.id === "R0346").length, 1);
  assert.deepEqual(realView("W0040", { ref: "1:2" }).mefarshim, [], "no expansion to other mishnayos");
  assert.deepEqual(realView("W0040", { ref: "2:1" }).mefarshim, []);
  for (const id of ["R0008", "R0346"]) assert.deepEqual(plain(real.resources.find((r) => r.id === id).associations[0].scope), { scheme: "unparsed" }, "approved scope not expanded");
});
test("real language evidence: only R0011, R0008, R0031, R0032, R0060, R0044, only he and en, nothing inherited", realOpts, () => {
  const withLang = real.resources.filter((r) => r.languages).map((r) => r.id).sort();
  assert.deepEqual(withLang, ["R0008", "R0011", "R0031", "R0032", "R0044", "R0060"]);
  for (const id of withLang) assert.deepEqual(plain(real.resources.find((r) => r.id === id).languages), ["he", "en"]);
  for (const id of ["R0012", "R0010", "R0007", "R0122", "R0270", "R0346"]) assert.equal(real.resources.find((r) => r.id === id).languages, undefined, id);
  assert.ok(real.resources.every((r) => r.language === null), "no single-language claim was invented");
  const tanya = realView("W0140", { ref: "1 portion 1", sec: "Likutei Amarim" });
  assert.deepEqual(tanya.facets.map((f) => f.code).sort(), ["en", "he"]);
  assert.equal(tanya.unknownPresent, true, "unverified resources stay under All languages");
  assert.ok(!lang.filterByLanguage(tanya.ranked, ["en"]).some((c) => c.resource.id === "R0012"), "the video's language stays unknown");
});
test("real editions: Mahadura Kama and Basra stay distinct with no preselection; W0191 is the parent of W0208", realOpts, () => {
  const v = realView("W0143", { ref: "1" });
  assert.deepEqual(v.editions.sort(), ["Mahadura Basra", "Mahadura Kama"]);
  assert.equal(v.editionMatters, true);
  assert.ok(v.blocked.has("R0031") && v.blocked.has("R0032"), "text withheld until an edition is chosen");
  assert.equal(real.works.find((w) => w.id === "W0208").parentWorkId, "W0191");
  assert.equal(real.works.filter((w) => w.parentWorkId).length, 1);
  assert.deepEqual(cls_ids(realView("W0191", { ref: "1" }), "exact"), [], "no coverage inherited from the child");
});

test("approved editorial pathway drafts stay private: no real pathway is projected, committed or routable", realOpts, () => {
  assert.ok(!real.pathways || real.pathways.length === 0, "the real projection carries no pathways");
  assert.deepEqual(plain(synthetic.pathways.map((p) => p.id)), ["S-P1"], "the only committed pathway is the synthetic fixture");
  for (const f of ["draft-copy.json", "synthetic.json", "withdrawals.json"]) {
    const text = readFileSync(new URL("../src/content/library/" + f, import.meta.url), "utf8");
    assert.ok(!/\bP00[0-9]\b|Begin learning Tanya|Mishnah foundations|Practical Halacha foundations/.test(text), f + " holds no editorial pathway draft");
  }
  assert.deepEqual(pathwaysOf(real), [], "no pathway route exists for the real data");
});

// ---------- chapter-level commentary: narrower, same and wider are kept apart ----------
const covers = (p, q) => plain(mView(p, q).mefarshim.map((m) => [m.resource.id, m.covers]));
test("Mefarshim: commentary inside a chapter, on the whole chapter and on the same passage are three different things", () => {
  const p = clone(synthetic);
  // Chapter 2 asked: the whole-chapter commentary is the same scope; the commentary on 2:1 only covers part of it.
  assert.deepEqual(covers(p, { ref: "2" }), [["S-R21", "same"], ["S-R19", "narrower"]], "same first, then narrower");
  // 2:1 asked: commentary on exactly 2:1 is the same scope; the whole-chapter commentary is wider, listed after it.
  assert.deepEqual(covers(p, { ref: "2:1" }), [["S-R19", "same"], ["S-R21", "wider"]]);
  // 2:2 asked: only the whole-chapter commentary covers it, as wider; the 2:1 commentary does not.
  assert.deepEqual(covers(p, { ref: "2:2" }), [["S-R21", "wider"]]);
  // 1:1 asked: chapter 2 commentary is irrelevant.
  assert.deepEqual(covers(p, { ref: "1:1" }), [["S-R17", "same"], ["S-R18", "same"]]);
  // Never base coverage, whichever direction.
  for (const ref of ["2", "2:1", "2:2"]) {
    const v = mView(p, { ref });
    for (const k of Object.keys(v.byRelevance)) assert.ok(!v.byRelevance[k].some((c) => ["S-R19", "S-R21"].includes(c.resource.id)), ref + " " + k);
  }
  assert.equal(cls.scopeRelation({ scheme: "unparsed" }, { workId: "S-W8", scheme: "numeric", parts: [1, 1] }), null);
});

// ---------- pathway duration wording in four locales, single value and range, RTL ----------
const approved = {
  pathMinutes: { en: "About {n} minutes", he: "בערך {n} דקות", fr: "Environ {n} minutes", es: "Unos {n} minutos" },
  pathObjective: { en: "Goal", he: "מטרה", fr: "Objectif", es: "Objetivo" },
  pathPrereq: { en: "Before you begin", he: "לפני שמתחילים", fr: "Avant de commencer", es: "Antes de empezar" },
  pathCoverage: { en: "What this covers", he: "היקף הלימוד", fr: "Ce que couvre ce parcours", es: "Qué cubre este itinerario" },
  pathOptional: { en: "Optional resources", he: "מקורות לבחירה", fr: "Ressources facultatives", es: "Recursos opcionales" },
};
test("the five pathway labels are exactly the approved wording in all four locales", () => {
  const d = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
  for (const [key, byLocale] of Object.entries(approved)) for (const [l, text] of Object.entries(byLocale)) assert.equal(d[l].Library[key], text, `${key} ${l}`);
});
test("duration: single values and ranges read correctly in every locale; Hebrew keeps digits in order inside RTL text", () => {
  const { minutesValue } = loadLib("duration");
  const d = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
  const say = (l, m) => new IntlMessageFormat(d[l].Library.pathMinutes, l).format({ n: minutesValue(m, l) });
  assert.deepEqual(["en", "fr", "es"].map((l) => say(l, 20)), ["About 20 minutes", "Environ 20 minutes", "Unos 20 minutos"]);
  assert.deepEqual(["en", "fr", "es"].map((l) => say(l, [15, 20])), ["About 15\u201320 minutes", "Environ 15\u201320 minutes", "Unos 15\u201320 minutos"]);
  assert.equal(say("he", 20), "בערך \u206620\u2069 דקות");
  assert.equal(say("he", [15, 20]), "בערך \u206615\u201320\u2069 דקות", "the range is one left-to-right isolate: it cannot reorder to 20-15");
  assert.equal(minutesValue([30, 30], "en"), "30", "an equal pair is shown once");
  assert.equal(minutesValue(undefined, "en"), null);
  const isolates = (s) => (s.match(/[\u2066\u2069]/g) ?? []).length;
  assert.equal(isolates(say("he", [15, 20])), 2);
  for (const l of ["en", "fr", "es"]) assert.equal(isolates(say(l, [15, 20])), 0, "no invisible marks outside Hebrew");
});
test("duration: a single minute or a backwards range is refused so the plural sentence is always correct", () => {
  const p = fixture();
  const bad = (m) => { const q = clone(p); q.pathways[0].minutes = m; return val.validateProjection(q); };
  assert.deepEqual(bad(2), []); assert.deepEqual(bad([1, 5]), []); assert.deepEqual(bad([15, 20]), []);
  for (const m of [1, 0, [10, 10], [20, 15], [1, 600.5], 601, "15"]) assert.ok(bad(m).some((e) => /invalid duration/.test(e)), JSON.stringify(m));
});

// ---------- an activity-only step survives the withdrawal of its optional material ----------
test("withdrawing optional material never removes an otherwise valid activity-only step or its pathway", () => {
  const p = fixture();
  // Step 3 has an instruction and only optional material; withdrawing the material leaves a valid activity-only step.
  p.pathways[0].steps[2] = { kind: "reflect", activity: "Synthetic: explain it in your own words.", required: [], optional: ["S-R3"] };
  assert.deepEqual(val.validateProjection(p), []);
  const out = wd.applyWithdrawals(p, new Set(["S-R3"]));
  assert.equal(out.pathways.length, 1, "the pathway stays");
  assert.deepEqual(plain(out.pathways[0].steps[2]), { kind: "reflect", activity: "Synthetic: explain it in your own words.", required: [], optional: [] });
  assert.equal(out.pathways[0].steps.length, 4, "no step is dropped or renumbered");
  assert.deepEqual(val.validateProjection(out), []);
  assert.deepEqual(pathwaysOf(out), ["/library/pathway/S-P1"]);
  // Without an instruction the same step would be hollow once its material is gone: that hides the pathway.
  const q = fixture();
  q.pathways[0].steps[2] = { required: [], optional: ["S-R3"] };
  assert.deepEqual(wd.applyWithdrawals(q, new Set(["S-R3"])).pathways, []);
});

// ---------- Mefarshim: the covered reference is shown exactly, never broader ----------
test("scopeLabel shows exactly the verified base reference, as digits only, with no unverified amud", () => {
  const b = (f, fa, t, ta) => ({ scheme: "bavli", from: { daf: f, amud: fa }, to: { daf: t, amud: ta } });
  assert.equal(view.scopeLabel(b(2, "a", 2, "a"), "en"), "2a");
  assert.equal(view.scopeLabel(b(2, "a", 3, "b"), "en"), "2a–3b");
  assert.equal(view.scopeLabel(b(2, null, 2, null), "en"), "2", "an unfixed amud shows the daf alone");
  assert.equal(view.scopeLabel(b(2, "a", 2, "a"), "he"), "ב׳ ע״א");
  assert.equal(view.scopeLabel(b(2, "a", 3, "b"), "he"), "ב׳ ע״א–ג׳ ע״ב");
  const n = (from, to) => ({ scheme: "numeric", from, to });
  assert.equal(view.scopeLabel(n([2], [2]), "en"), "2");
  assert.equal(view.scopeLabel(n([2, 1], [2, 3]), "en"), "2:1–3");
  assert.equal(view.scopeLabel(n([1], [3]), "en"), "1–3");
  assert.equal(view.scopeLabel(n([1, 5], [2, 3]), "en"), "1:5–2:3");
  assert.equal(view.scopeLabel({ scheme: "unparsed" }, "en"), "", "unstructured scopes show nothing");
});

test("every Mefarshim card receives its covered reference from the structured commentary scope", () => {
  const page = readFileSync("src/app/[locale]/library/[work]/page.tsx", "utf8");
  // TL-UX-10: the covered reference is still taken only from the structured commentary scope; it now travels with the Meforshim entry to its card.
  assert.match(page, /covers: \(m\) => scopeLabel\(m\.association\.commentary!\.baseScope, locale\)/);
  assert.match(readFileSync("src/lib/library/sections.ts", "utf8"), /covers: args\.covers\(m\)/);
  assert.match(page, /covers=\{e\.covers\}/);
  assert.match(readFileSync("src/components/library/ResultCard.tsx", "utf8"), /\{covers \? \(/);
});

// ---------- RC-E01 editorial integration (private evidence; skipped when the private projection is absent) ----------
test("RC-E01: all eleven verified Bavli ranges are navigation bounds, with each end valid and the adjacent amud invalid", { skip: !real || !evidence }, () => {
  const want = { W0041: [2, "a", 64, "a"], W0053: [2, "a", 157, "b"], W0055: [2, "a", 105, "a"], W0057: [2, "a", 121, "b"], W0062: [2, "a", 56, "b"], W0064: [2, "a", 40, "b"],
    W0066: [2, "a", 35, "a"], W0068: [2, "a", 31, "a"], W0070: [2, "a", 32, "a"], W0112: [2, "a", 142, "a"], W0124: [25, "b", 33, "b"] };
  for (const [id, [fd, fa, ld, la]] of Object.entries(want)) {
    const w = real.works.find((x) => x.id === id);
    assert.deepEqual(plain(w.bounds), { firstDaf: fd, firstAmud: fa, lastDaf: ld, lastAmud: la }, id);
    checkExtent((work, q) => wv.buildWorkView(real, work, q), w, w.bounds, w.title);
  }
  assert.equal(real.works.filter((w) => w.bounds).length, 11, "no bounds beyond the eleven verified ranges");
  // Bounds are navigation only: a valid daf with no listed resource still offers nothing as a match.
  const shabbos = real.works.find((x) => x.id === "W0053");
  assert.equal(wv.buildWorkView(real, shabbos, { ref: "157b" }).byRelevance.exact.length, 0);
});

test("RC-E01: scoped language is bound only where the approved listing's own scope matches the evidence; R0043 stays unknown", { skip: !real }, () => {
  const langs = Object.fromEntries(real.resources.filter((r) => r.languages).map((r) => [r.id, [...r.languages]]));
  assert.deepEqual(plain(Object.keys(langs).sort()), ["R0008", "R0011", "R0031", "R0032", "R0044", "R0060"]);
  for (const l of Object.values(langs)) assert.deepEqual(plain(l), ["he", "en"]);
  const r43 = real.resources.find((r) => r.id === "R0043");
  assert.equal(r43.languages, undefined, "evidence covers only the first paragraph of a chapter-level listing: deferred, not widened");
  assert.equal(r43.language, null);
  for (const id of ["R0060", "R0044"]) assert.equal(real.resources.find((r) => r.id === id).associations[0].edition ?? null, id === "R0060" ? "Eliyahu Touger translation" : null, "a translation label is not set as an edition unless the register already approved it");
  assert.equal(real.resources.filter((r) => r.language).length, 0, "register language claims stay null");
});

test("RC-E01: Mechilta stays split and narrow: work landings only for W0209 and W0210, no W0199, Sifrei W0201 separate", { skip: !real }, () => {
  assert.equal(real.works.find((w) => w.id === "W0199"), undefined, "the umbrella is not newly exposed");
  const assoc = (id) => plain(real.resources.find((r) => r.id === id).associations);
  assert.equal(assoc("R0292-A").length, 1); assert.equal(assoc("R0292-A")[0].workId, "W0209"); assert.equal(assoc("R0292-A")[0].relationship, "work_landing");
  assert.equal(assoc("R0292-B")[0].workId, "W0210"); assert.equal(assoc("R0292-B")[0].relationship, "work_landing");
  assert.deepEqual(assoc("R0348").map((a) => [a.workId, JSON.stringify(a.scope.from)]), [["W0209", "[1,8]"]]);
  assert.deepEqual(assoc("R0349").map((a) => [a.workId, JSON.stringify(a.scope.from)]), [["W0201", "[1]"]]);
  for (const id of ["R0292-A", "R0292-B"]) assert.ok(!real.resources.find((r) => r.id === id).associations.some((a) => a.scope), id + " never carries a passage scope");
});

test("RC-E01: held records and the held IDs never enter the projection", { skip: !real || !existsSync(new URL("../src/content/library/private/held-ids.json", import.meta.url)) }, () => {
  // The held IDs live only in the git-ignored private folder, never in the repository.
  const held = JSON.parse(readFileSync(new URL("../src/content/library/private/held-ids.json", import.meta.url), "utf8"));
  for (const id of held) assert.equal(real.resources.find((r) => r.id === id), undefined, id);
  assert.equal(real.resources.length, 350);
});

test("draft wording: every key keeps the same placeholders in all four locales, none is empty, Hebrew always contains Hebrew", () => {
  const d = JSON.parse(readFileSync("src/content/library/draft-copy.json", "utf8"));
  const ph = (s) => (String(s).match(/\{[a-zA-Z]+\}/g) ?? []).sort().join();
  for (const [k, v] of Object.entries(d.en.Library)) {
    if (typeof v !== "string") continue;
    for (const l of ["he", "fr", "es"]) {
      const x = d[l].Library[k];
      assert.ok(String(x).trim(), `${k} (${l}) is empty`);
      assert.equal(ph(x), ph(v), `${k} (${l}) placeholders differ from English`);
    }
    assert.match(d.he.Library[k], /[֐-׿]/, `${k} (he) has no Hebrew letters`);
  }
});

test("RC-E01: all 47 standalone discovery resources are found by their own title, without any invented work association", { skip: !real }, () => {
  const standalone = real.resources.filter((r) => r.standalone === "discovery");
  assert.equal(standalone.length, 47);
  assert.ok(standalone.every((r) => r.associations.length === 0), "no association was invented");
  // Same matching as the library page: every token of the query must be in the normalized title; first 12 shown.
  const hits = (q) => real.resources.filter((r) => search.normalizeTitle(q).split(" ").every((t) => search.normalizeTitle(r.title).includes(t))).slice(0, 12);
  const missed = standalone.filter((r) => !hits(r.title).some((h) => h.id === r.id)).map((r) => r.id);
  assert.deepEqual(plain(missed), [], "findable by full title");
});

// ---------- final design round: units, relation labels, resource browsing, shelf ----------
const units = loadLib("units");
const browse = loadLib("browse");

test("units: the requested reference picks Possuk, Mishnah, Siman, Se'if, Perek or Amud, else the general fallback", () => {
  const num = (parts, extra = {}) => ({ scheme: "numeric", workId: "x", parts, ...extra });
  assert.equal(units.unitOf({ category: "Tanach" }, num([1, 1])), "possuk");
  assert.equal(units.unitOf({ category: "Tanach" }, num([1])), "perek");
  assert.equal(units.unitOf({ category: "Mishnah" }, num([1, 1])), "mishnah");
  assert.equal(units.unitOf({ category: "Mishnah" }, num([2])), "perek");
  assert.equal(units.unitOf({ category: "Halacha" }, num([235])), "siman");
  assert.equal(units.unitOf({ category: "Halacha" }, num([235, 2])), "seif");
  assert.equal(units.unitOf({ category: "Gemara" }, bavli(2, "a")), "amud");
  assert.equal(units.unitOf({ category: "Chabad Chassidus" }, num([1], { portion: 1 })), "ref", "a daily portion is not a perek");
  assert.equal(units.unitOf({ category: "Rambam" }, num([1, 2])), "ref");
  assert.equal(units.unitOf({ category: "Tanach" }, null), "ref");
  assert.equal(units.unitCopyKey("possuk", true), "unit.possukP");
});

test("approved unit and relation wording: every locale has every unit (singular and plural) and the three relation labels with {unit}", () => {
  const d = JSON.parse(readFileSync("src/content/library/draft-copy.json", "utf8"));
  const keys = ["possuk", "daf", "amud", "mishnah", "siman", "seif", "perek", "ref"];
  for (const l of ["en", "he", "fr", "es"]) {
    const L = d[l].Library;
    for (const k of keys) for (const s of ["", "P"]) assert.ok(String(L.unit[k + s] ?? "").trim(), `${l} unit.${k}${s}`);
    for (const s of ["same", "wider", "narrower"]) assert.ok(L.rel[s].includes("{unit}"), `${l} rel.${s}`);
    assert.ok(L.comH.includes("{unit}"), `${l} comH`);
  }
  assert.equal(d.en.Library.comH, "Mefarshim on {unit}");
  assert.equal(d.he.Library.rel.same, "פירוש על {unit}");
  assert.match(d.en.Library.rel.wider, /includes \{unit\}/);
  assert.equal(d.en.Library.browseStandalone, "General Torah Resources"); // proposed in TL-UX-01; awaiting owner approval
  assert.equal(d.he.Library.browseStandalone, "מקורות תורניים כלליים");
  assert.equal(d.fr.Library.browseStandalone, "Ressources générales de Torah");
  assert.equal(d.es.Library.browseStandalone, "Recursos generales de Torá");
  const headings = { en: "All Resources", he: "כל המקורות", fr: "Toutes les ressources", es: "Todos los recursos" };
  for (const l of ["en", "he", "fr", "es"]) {
    assert.equal(d[l].Library.browseH, headings[l], `${l} All Resources heading`);
    assert.ok(!Object.hasOwn(d[l].Library, "browseLede"), `${l} obsolete description removed`);
    assert.ok(d[l].Library.browseStandalone, l);
  }
});

test("browse: every approved resource once (350), standalone included, formats partition the catalogue, no association invented", { skip: !real }, () => {
  const all = browse.browseResources(real, "all", "all");
  assert.equal(all.length, 350);
  assert.equal(new Set(all.map((r) => r.id)).size, 350, "no duplicate card");
  const standalone = browse.browseResources(real, "all", "standalone");
  assert.equal(standalone.length, 47);
  assert.ok(standalone.every((r) => r.associations.length === 0));
  const c = browse.browseCounts(real, "all");
  assert.equal(c.text, 227); assert.equal(c.audio, 40); assert.equal(c.video, 14);
  for (const f of ["text", "audio", "video"]) assert.ok(browse.browseResources(real, f, "all").every((r) => r.format === f));
  assert.ok(standalone.some((r) => r.format === "audio") && browse.browseResources(real, "audio", "standalone").length > 0, "standalone resources appear under Listen too");
  assert.ok(browse.browseResources(real, "text", "all").some((r) => r.associations.length > 0), "work-associated resources appear under Read");
  const multi = real.resources.find((r) => r.associations.length > 1);
  if (multi) { assert.equal(browse.browseResources(real, "all", "all").filter((r) => r.id === multi.id).length, 1); assert.equal(browse.browseAssociation(multi).referenceLabel, undefined, "no label guessed among several"); }
});

test("shelf: the eight chosen works resolve to existing canonical IDs with the expected titles; none invented", { skip: !real }, () => {
  const want = { W0001: "Bereishis", W0140: "Tanya", W0040: "Mishnah Brachos", W0041: "Talmud Bavli: Brachos", W0187: "Mishneh Torah", W0179: "Kitzur Shulchan Aruch", W0208: "Shaar Habitachon", W0192: "Mesillas Yesharim" };
  assert.deepEqual(plain(real.shelf), Object.keys(want));
  for (const [id, title] of Object.entries(want)) assert.equal(real.works.find((w) => w.id === id)?.title, title, id);
  assert.equal(new Set(real.shelf).size, 8);
  const bad = clone(real); bad.shelf = ["W0001", "W0001"]; assert.ok(val.validateProjection(bad).some((e) => /twice/.test(e)));
  bad.shelf = ["nope"]; assert.ok(val.validateProjection(bad).some((e) => /unknown work/.test(e)));
});

// ---------- work URL identifiers (regression for the hyphenated-ID defect found in TL-QA-01 33bb95dd) ----------
test("work segments: hyphenated IDs (S-W1) resolve, ordinary IDs resolve, canonical URL round-trips for every work", () => {
  const works = synthetic.works;
  assert.ok(works.some((w) => w.id.includes("-")), "the synthetic fixture has hyphenated IDs");
  for (const w of works) {
    const slug = view.workSlug(w);
    assert.equal(view.findWorkBySegment(works, slug)?.id, w.id, slug);
    assert.equal(view.findWorkBySegment(works, w.id)?.id, w.id, "bare id");
    assert.equal(view.findWorkBySegment(works, encodeURIComponent(slug))?.id, w.id, "percent-encoded form");
  }
  assert.equal(view.findWorkBySegment(works, "S-W1-talmud-bavli-berachos")?.id, "S-W1");
  assert.equal(view.findWorkBySegment(works, "S-W1-an-old-title")?.id, "S-W1", "wrong slug after a correct ID resolves (page redirects to canonical)");
  if (real) for (const w of real.works) assert.equal(view.findWorkBySegment(real.works, view.workSlug(w))?.id, w.id, w.id);
});

test("work segments: malformed, unknown, partial, oversized and ambiguous identifiers fail closed", () => {
  const works = synthetic.works;
  for (const bad of ["", "S", "S-", "S-W", "S-W1x", "S-W1x-talmud", "s-w1-talmud", "nope", "%E0%A4%A", "%", "S-W1%00", "S-W1%2Fx", "S-W1-..%2F..", "a".repeat(300), "S-W999-x"]) {
    assert.equal(view.findWorkBySegment(works, bad), null, JSON.stringify(bad));
  }
  assert.equal(view.safeDecode("%E0%A4%A"), null);
  // Nested IDs "A" and "A-B": the exact canonical form wins; a non-canonical segment that fits both is refused.
  const nested = [{ id: "A", title: "First" }, { id: "A-B", title: "Second" }];
  assert.equal(view.findWorkBySegment(nested, "A-B-second")?.id, "A-B");
  assert.equal(view.findWorkBySegment(nested, "A-first")?.id, "A");
  assert.equal(view.findWorkBySegment(nested, "A-B")?.id, "A-B");
  assert.equal(view.findWorkBySegment(nested, "A-B-unknown"), null, "ambiguous non-canonical fails closed");
  const dup = [{ id: "a", title: "b-x" }, { id: "a-b", title: "x" }];
  assert.equal(view.findWorkBySegment(dup, "a-b-x"), null, "two canonical matches fail closed");
});

test("work segments: the page keeps reference queries through the canonical redirect and never calls decodeURIComponent unguarded", () => {
  const page = readFileSync("src/app/[locale]/library/[work]/page.tsx", "utf8");
  assert.match(page, /safeDecode\(segment\) !== workSlug\(work\)/);
  assert.match(page, /keep\.append\(k, x\)/, "query parameters are carried to the canonical URL");
  for (const f of ["src/app/[locale]/library/[work]/page.tsx", "src/app/[locale]/library/pathway/[id]/page.tsx", "src/lib/library/data.ts"]) {
    assert.ok(!/decodeURIComponent\(/.test(readFileSync(f, "utf8")), f + " decodes only through safeDecode");
  }
});

test("standalone filter: exactly the 47 eligible resources, no duplicates, no invented associations, combines with every format filter", { skip: !real }, () => {
  const eligible = real.resources.filter((r) => r.associations.length === 0 && r.standalone === "discovery");
  assert.equal(eligible.length, 47);
  const sa = browse.browseResources(real, "all", "standalone");
  assert.deepEqual(sa.map((r) => r.id).sort(), eligible.map((r) => r.id).sort());
  assert.equal(new Set(sa.map((r) => r.id)).size, 47, "no duplicate cards");
  assert.ok(sa.every((r) => r.associations.length === 0));
  let sum = 0;
  for (const f of ["text", "audio", "video"]) {
    const part = browse.browseResources(real, f, "standalone");
    assert.ok(part.every((r) => sa.some((x) => x.id === r.id) && view.matchesFormat(r.format, f)), f);
    sum += part.length;
  }
  const other = sa.filter((r) => !["text", "audio", "video"].includes(r.format)).length;
  assert.equal(sum + other, 47, "text+audio+video plus unclassified formats (shown under All only) account for all 47");
  assert.equal(browse.parseBrowseScope("standalone"), "standalone");
  assert.equal(browse.parseBrowseScope("x"), "all");
  assert.equal(browse.browseCounts(real, "standalone").all, 47);
  assert.equal(browse.browseCounts(real, "all").all, 350);
  // The cards of the standalone list carry no reference label.
  assert.ok(sa.every((r) => browse.browseAssociation(r).workId === "" ));
});

test("unit labels: Amud for a Bavli request, Daf only if a request lacked its amud, and a bare daf is never a request", () => {
  const g = { category: "Gemara" };
  assert.equal(units.unitOf(g, { scheme: "bavli", workId: "x", daf: 2, amud: "a" }), "amud");
  assert.equal(units.unitOf(g, { scheme: "bavli", workId: "x", daf: 2, amud: null }), "daf");
  assert.equal(ref.parseReferenceInput("2").kind, "ambiguous-daf", "a bare daf asks which amud and shows no Mefarshim");
  assert.equal(ref.parseReferenceInput("2a").kind, "daf");
});

test("every library page route fails closed (404) when the library is off, and the route inventory is complete", () => {
  const root = "src/app/[locale]/library";
  const pages = [];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name === "page.tsx") pages.push(p.replace(/\\/g, "/")); } };
  walk(root);
  assert.deepEqual(pages.map((p) => p.slice(root.length)).sort(), ["/[work]/page.tsx", "/directory/page.tsx", "/page.tsx", "/pathway/[id]/page.tsx", "/resources/page.tsx", "/subject/[slug]/page.tsx"]);
  for (const p of pages) {
    const src = readFileSync(p, "utf8");
    assert.match(src, /loadLibrary\(\)/, p);
    assert.match(src, /if \(!lib[^)]*\) notFound\(\)|if \(!lib\) notFound\(\)|notFound\(\)/, p + " calls notFound");
  }
  // loadLibrary returns null while the library is off.
  assert.match(readFileSync("src/lib/library/data.ts", "utf8"), /libraryEnabled\(|libraryMode\(/);
});

// Hebrew and transliterated card titles state exactly the same units (no Hebrew Possuk dropped from a Possuk reference).
test("canonical card titles: Hebrew and transliterated units always correspond (real data, skipped without the private projection)", realOpts, () => {
  const pairs = [["פרקים", "Perakim"], ["פרק", "Perek"], ["פסוק", "Possuk"], ["משנה", "Mishnah"], ["סימן", "Siman"], ["סעיף", "Se'if"], ["דף", "Daf"]];
  let checked = 0;
  for (const r of real.resources) for (const a of r.associations ?? []) {
    const w = real.works.find((x) => x.id === a.workId);
    const c = w && view.canonicalCardTitle(w, a);
    if (!c) continue;
    const count = (text, word) => text.split(new RegExp(word === "פרק" ? "פרק(?!ים)" : word === "Perek" ? "Perek(?!im)" : word)).length - 1;
    for (const [h, l] of pairs) {
      // Mishnah titles carry the work name "Mishnah"/"משנה"; compare only the reference part after the dash
      const hr = c.hebrew.split(" — ").slice(-1)[0], lr = c.latin.split(" — ").slice(-1)[0];
      assert.equal(count(hr, h), count(lr, l), `${r.id} ${c.hebrew} / ${c.latin}: ${h} vs ${l}`);
    }
    checked++;
  }
  assert.ok(checked > 50, "checked " + checked);
});

test("a chapter range on a Halacha work reads Simanim, not Perakim (master audit item C1)", () => {
  const work = { id: "wx", title: "Test Shulchan Aruch", hebrewTitle: "שולחן ערוך בדיקה", category: "Halacha" };
  const association = { workId: "wx", relationship: "exact", scope: { scheme: "numeric", from: [8], to: [10] } };
  const c = view.canonicalCardTitle(work, association);
  assert.equal(c.hebrew, "שולחן ערוך בדיקה — סימנים ח׳–י׳");
  assert.equal(c.latin, "Test Shulchan Aruch — Simanim 8–10");
});

test("a chapter range on a Tanach/default work still reads Perakim (unchanged)", () => {
  const work = { id: "wy", title: "Test Chumash", hebrewTitle: "חומש בדיקה", category: "Tanach" };
  const association = { workId: "wy", relationship: "exact", scope: { scheme: "numeric", from: [8], to: [10] } };
  const c = view.canonicalCardTitle(work, association);
  assert.equal(c.hebrew, "חומש בדיקה — פרקים ח׳–י׳");
  assert.equal(c.latin, "Test Chumash — Perakim 8–10");
});

test("Aramaic has its own language label, shown in its own name like Hebrew and Yiddish (master audit item 11)", () => {
  assert.equal(view.languageName("arc"), "ארמית");
});

// Owner-approved legacy scope corrections; exercise the actual committed catalogue, not the optional private projection.
test("R0042 and R0044 keep their destinations but cannot masquerade as unqualified chapter references", () => {
  const catalogue = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
  const association = (id) => catalogue.resources.find((r) => r.id === id).associations[0];
  const chapter = { workId: "W0192", scheme: "numeric", parts: [1] };
  assert.equal(cls.associationRelevance(association("R0043"), chapter), "exact");
  assert.equal(cls.associationRelevance(association("R0044"), chapter), "related");
  const treatise = { workId: "W0191", scheme: "numeric", parts: [1, 4] };
  assert.equal(cls.associationRelevance(association("R0042"), treatise), "related");
  assert.equal(cls.associationRelevance(association("R0042"), { ...treatise, section: "First Treatise" }), "related");
  assert.equal(cls.associationRelevance(association("R0042"), { ...treatise, section: "Tenth Treatise" }), "exact");
});
