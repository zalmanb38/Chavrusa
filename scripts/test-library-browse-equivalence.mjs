// Characterization test: the optimized browse functions must equal the original implementation
// (scripts/fixtures/browse-legacy.ts.txt, a verbatim copy of src/lib/library/browse.ts before the optimization)
// on the real catalogue and on synthetic catalogues: ordering, counts, subject facets, page slices, all four locales.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { loadLib } from "./library-ts.mjs";
import { syntheticProjection } from "./fixtures/synthetic-projection.mjs";

function loadLegacy() {
  const source = readFileSync(new URL("./fixtures/browse-legacy.ts.txt", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  const req = (id) => (id === "./view" ? loadLib("view") : (() => { throw new Error(id); })());
  new Function("module", "exports", "require", outputText)(mod, mod.exports, req);
  return mod.exports;
}

const legacy = loadLegacy();
const current = loadLib("browse");
const view = loadLib("view");
const draft = JSON.parse(readFileSync(new URL("../src/content/library/draft-copy.json", import.meta.url), "utf8"));
const catalogue = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));

const FORMATS = ["all", "text", "audio", "video", "other"];
const SCOPES = ["all", "standalone"];
const PAGE = 25;

/** The resources page's data pipeline (src/app/[locale]/library/resources/page.tsx), parameterized by implementation. */
function pipeline(impl, p, locale, format, scope, subjectParam, pageNo) {
  const counts = impl.browseCounts(p, scope);
  const all = impl.sortBySubject(p, impl.browseResources(p, format, scope));
  const subjects = impl.subjectOrder(p).filter((c) => all.some((x) => x.subject === c));
  const subjectFilter = subjectParam === "general" ? "general" : (subjects.find((c) => c !== null && view.subjectSlug(c) === subjectParam) ?? null);
  const matchedRows = subjectFilter === null ? all : all.filter((x) => (subjectFilter === "general" ? x.subject === null : x.subject === subjectFilter));
  const pg = impl.paginate(matchedRows, pageNo, PAGE);
  const cat = draft[locale].Library.cat ?? {};
  return {
    counts,
    subjects,
    headings: subjects.map((c) => (c === null ? draft[locale].Library.browseStandalone : (cat[c] ?? c))),
    total: matchedRows.length,
    page: { page: pg.page, pages: pg.pages, from: pg.from, to: pg.to },
    rows: pg.items.map((x) => [x.subject, x.resource.id, x.resource.order]),
    kickers: pg.items.map((x) => impl.browseAssociation(x.resource)),
  };
}

function compare(name, p, { locales = ["en", "he", "fr", "es"], pages = [0, 1, 2, 3, 99] } = {}) {
  test(`${name}: identical to the original implementation`, () => {
    // Each implementation gets its own deep copy, so one cannot affect the other (and mutation would be seen).
    const a = structuredClone(p);
    const b = structuredClone(p);
    for (const scope of SCOPES) {
      assert.deepEqual(current.browseCounts(b, scope), legacy.browseCounts(a, scope));
      for (const format of FORMATS) {
        const x = legacy.browseResources(a, format, scope);
        const y = current.browseResources(b, format, scope);
        assert.deepEqual(y, x, `browseResources ${format}/${scope}`);
        assert.deepEqual(current.sortBySubject(b, y), legacy.sortBySubject(a, x), `sortBySubject ${format}/${scope}`);
      }
    }
    assert.deepEqual(current.subjectOrder(b), legacy.subjectOrder(a));
    for (const r of a.resources) assert.equal(current.resourceSubject(b, r), legacy.resourceSubject(a, r));
    // Whole page pipeline: facets, subject filter (every subject, general, unknown), pagination boundaries, locales.
    const subjectParams = [undefined, "general", "no-such-subject", ...legacy.subjectOrder(a).filter(Boolean).map((c) => view.subjectSlug(c))];
    // The full subject x page cross runs for the first locale; the others (sorting is locale-independent, only the
    // heading text differs) run every format/scope with the unfiltered and general views and two pages, to keep this fast.
    for (const locale of locales)
      for (const scope of SCOPES)
        for (const format of FORMATS)
          for (const sub of locale === locales[0] ? subjectParams : subjectParams.slice(0, 2))
            for (const pageNo of locale === locales[0] ? pages : pages.slice(1, 3)) assert.deepEqual(pipeline(current, b, locale, format, scope, sub, pageNo), pipeline(legacy, a, locale, format, scope, sub, pageNo), `${locale}/${format}/${scope}/${sub}/${pageNo}`);
    // Repeated calls (cache hits) and returned arrays that callers mutate must not change later results.
    const first = current.browseResources(b, "all", "all");
    first.length = 0;
    assert.deepEqual(current.browseResources(b, "all", "all"), legacy.browseResources(a, "all", "all"));
    const so = current.subjectOrder(b);
    so.length = 0;
    assert.deepEqual(current.subjectOrder(b), legacy.subjectOrder(a));
  });
}

compare("real catalogue", catalogue, { pages: [0, 1, 2, 7, 999] });
compare("empty projection", { schema: "x", works: [], resources: [] });
compare("resources without works", { schema: "x", works: [], resources: syntheticProjection(60).resources });
compare("synthetic 300 (seed 7)", syntheticProjection(300));
compare("synthetic 300 (seed 99)", syntheticProjection(300, 40, 99));
compare("synthetic 1,000", syntheticProjection(1000), { locales: ["he", "en"], pages: [1, 3, 80] });

test("a second projection object is indexed independently (cache is per projection)", () => {
  const p1 = syntheticProjection(200, 30, 1);
  const p2 = syntheticProjection(200, 30, 2);
  const before = current.browseCounts(p1, "all");
  current.browseResources(p2, "all", "all");
  assert.deepEqual(current.browseCounts(p1, "all"), before);
  assert.deepEqual(current.browseCounts(p2, "all"), legacy.browseCounts(p2, "all"));
});

test("operation count: the work lookup is built once per projection, not once per resource", () => {
  const p = syntheticProjection(1500);
  let visits = 0;
  const counted = { ...p, works: new Proxy(p.works, { get(t, k, r) { if (k === Symbol.iterator || k === "map") visits++; return Reflect.get(t, k, r); } }) };
  for (let i = 0; i < 3; i++) {
    current.browseCounts(counted, "all");
    current.sortBySubject(counted, current.browseResources(counted, "all", "all"));
  }
  assert.ok(visits <= 6, `works array traversed ${visits} times`);
});

test("adding or removing entries after the first call is picked up (index is rebuilt), matching the original", () => {
  const a = syntheticProjection(300, 40, 5);
  const b = structuredClone(a);
  const same = () => {
    for (const scope of SCOPES) assert.deepEqual(current.browseCounts(b, scope), legacy.browseCounts(a, scope));
    assert.deepEqual(current.sortBySubject(b, current.browseResources(b, "all", "all")), legacy.sortBySubject(a, legacy.browseResources(a, "all", "all")));
    assert.deepEqual(current.subjectOrder(b), legacy.subjectOrder(a));
  };
  same();
  for (const p of [a, b]) p.resources.push({ id: "late", order: -1, format: "audio", associations: [] });
  same();
  for (const p of [a, b]) p.works.push({ id: "wnew", order: -5, category: "Zohar" });
  same();
  for (const p of [a, b]) p.resources.splice(10, 20);
  same();
  for (const p of [a, b]) p.resources = p.resources.slice(0, 50);
  same();
});
