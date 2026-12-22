// TL-UX-11 Phase 1: "Direct link" derived reference links for the five Chumashim. Offline. Run: node --test scripts/test-library-reference-links.mjs
// Acceptance A1-A6 (A3/A4 prove the same module is ready for Mishnah, Bavli and Yerushalmi, using synthetic structures only).
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const rl = loadLib("referencelinks");
const wv = loadLib("workview");
const ps = loadLib("parshiyos");
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const S = read("../src/content/library/structures.json");
const cat = read("../src/content/library/catalogue.json");
const draft = read("../src/content/library/draft-copy.json");
const CHUMASH = ["W0001", "W0002", "W0003", "W0004", "W0005"];
const num = (workId, ...parts) => ({ scheme: "numeric", workId, parts });
const bav = (workId, daf, amud) => ({ scheme: "bavli", workId, daf, amud });
const ids = (list) => list.map((i) => i.resource.id);

// ---- helpers for synthetic projections ----
const work = (id, extra = {}) => ({ id, title: id, hebrewTitle: null, category: "Tanach", collection: null, author: null, scheme: "numeric", aliases: [], order: 1, ...extra });
const res = (id, provider, format, assoc, extra = {}) => ({ id, url: `https://x.example/${id}`, title: id, provider, format, language: null, associations: [assoc], order: 1, ...extra });
const landing = (workId, id = "R-L") => res(id, "Sefaria", "text", { workId, relationship: "work_landing" }, { url: "https://www.sefaria.org/Genesis" });
const exact11 = { workId: "W9001", relationship: "text_reference", scope: { scheme: "numeric", from: [1, 1], to: [1, 1] }, referenceLabel: "Genesis 1:1" };
const SYN = { schema: "chavrusa-library-structures-1", provider: "Sefaria", works: { W9001: { slug: "Genesis", kind: "chapter-verse", chapters: [31, 25] } } };
const proj = (resources) => ({ schema: "chavrusa-library-projection-1", works: [work("W9001")], resources });
const view = (resources, q, structures = SYN) => wv.buildWorkView(proj(resources), work("W9001"), q, structures);

test("structures.json: every entry is well-formed, matches its Sefer's visible Sefaria landing and category; the Chumashim are unchanged", () => {
  assert.equal(S.provider, "Sefaria");
  const kinds = {};
  for (const [id, e] of Object.entries(S.works)) {
    const w = cat.works.find((x) => x.id === id);
    assert.ok(rl.validStructure(e), id);
    if (id !== "W0178") assert.equal(e.slug, rl.sefariaLandingSlug(cat.resources, id), `${id}: slug must equal the catalogue's Sefaria landing`);
    const expected = id === "W0192" ? "Mussar and Hashkafa" : { "chapter-verse": "Tanach", "chapter-mishnah": "Mishnah", amud: "Gemara", "chapter-halacha": "Gemara", sections: "Halacha" }[e.kind];
    assert.equal(expected, w.category, id);
    kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
  }
  assert.deepEqual(kinds, { "chapter-verse": 39, "chapter-mishnah": 64, amud: 37, "chapter-halacha": 39, sections: 4 });
  assert.deepEqual(CHUMASH.map((id) => S.works[id].chapters.length), [50, 40, 27, 36, 34]);
  assert.equal(CHUMASH.reduce((n, id) => n + S.works[id].chapters.reduce((a, b) => a + b, 0), 0), 5846);
  const chapters = (kind) => Object.entries(S.works).filter(([id, e]) => e.kind === kind && id !== "W0192").map(([, e]) => e).reduce((n, e) => n + e.chapters.length, 0);
  assert.equal(chapters("chapter-verse"), 929, "all of Tanach");
  assert.equal(chapters("chapter-mishnah"), 525, "all of Mishnah");
});

test("A1: all 54 Parsha primary-text links are untouched", () => {
  assert.equal(CHUMASH.reduce((n, id) => n + ps.parshiyosOf(id).length, 0), 54);
  const b33 = cat.resources.filter((r) => /^R61(0\d|[1-4]\d|5[0-3])$/.test(r.id));
  assert.equal(b33.length, 54);
  for (const r of b33) {
    assert.equal(r.provider, "Sefaria");
    assert.equal(r.associations.length, 1);
    assert.equal(r.associations[0].relationship, "text_reference");
    assert.ok(CHUMASH.includes(r.associations[0].workId));
  }
  assert.equal(cat.resources.length, 6335, "catalogue resource count unchanged");
  assert.equal(cat.works.length, 377, "catalogue work count unchanged");
});

test("A2: every chapter and every verse of the five Chumashim links; one past each bound is refused", () => {
  let chapters = 0, verses = 0;
  for (const id of CHUMASH) {
    const e = S.works[id];
    e.chapters.forEach((n, i) => {
      const c = i + 1; chapters++;
      assert.equal(rl.deriveReferenceLink(id, num(id, c), S, cat.resources).url, `https://www.sefaria.org/${e.slug}.${c}`);
      for (let v = 1; v <= n; v++) {
        verses++;
        const l = rl.deriveReferenceLink(id, num(id, c, v), S, cat.resources);
        assert.equal(l.url, `https://www.sefaria.org/${e.slug}.${c}.${v}`);
        assert.deepEqual(JSON.parse(JSON.stringify(l.scope)), { scheme: "numeric", from: [c, v], to: [c, v] }, "scope equals the request exactly");
      }
      assert.equal(rl.deriveReferenceLink(id, num(id, c, n + 1), S, cat.resources), null, `${id} ${c}:${n + 1}`);
    });
    assert.equal(rl.deriveReferenceLink(id, num(id, e.chapters.length + 1), S, cat.resources), null);
  }
  assert.equal(chapters, 187);
  assert.equal(verses, 5846);
});

test("A2: Perek and Possuk through the real catalogue and page view: link, out-of-range and no whole-Sefer fallback", () => {
  const w = (id) => cat.works.find((x) => x.id === id);
  for (const [id, ref, url] of [["W0001", "50:26", "Genesis.50.26"], ["W0002", "40:38", "Exodus.40.38"], ["W0003", "27:34", "Leviticus.27.34"], ["W0004", "36:13", "Numbers.36.13"], ["W0005", "34:12", "Deuteronomy.34.12"]]) {
    const v = wv.buildWorkView(cat, w(id), { ref }, S);
    assert.equal(v.refStatus, "results", `${id} ${ref}`);
    assert.equal(v.derived?.resource.url, `https://www.sefaria.org/${url}`, `${id} ${ref}`);
  }
  for (const [id, ref] of [["W0001", "50:27"], ["W0001", "51"], ["W0002", "41"], ["W0003", "28:1"], ["W0004", "37"], ["W0005", "35"], ["W0005", "34:13"]]) {
    const v = wv.buildWorkView(cat, w(id), { ref }, S);
    assert.equal(v.refStatus, "out-of-range", `${id} ${ref}`);
    assert.equal(v.derived, null);
    assert.equal(v.request, null);
  }
  for (const ref of ["0", "1:0", "1:2:3", "abc"]) assert.equal(wv.buildWorkView(cat, w("W0001"), { ref }, S).derived, null, ref);
});

test("A3/A4: the same module is ready for Mishnah, Bavli and Yerushalmi (synthetic structures, nothing enabled)", () => {
  const T = {
    schema: "chavrusa-library-structures-1", provider: "Sefaria",
    works: {
      W9002: { slug: "Mishnah_Berakhot", kind: "chapter-mishnah", chapters: [5, 8] },
      W9003: { slug: "Jerusalem_Talmud_Berakhot", kind: "chapter-halacha", chapters: [9, 3] },
      W9004: { slug: "Berakhot", kind: "amud", first: [2, "a"], last: [64, "a"] },
    },
  };
  const vis = ["W9002", "W9003", "W9004"].map((id) => res(`R-${id}`, "Sefaria", "text", { workId: id, relationship: "work_landing" }, { url: `https://www.sefaria.org/${T.works[id].slug}` }));
  assert.equal(rl.deriveReferenceLink("W9002", num("W9002", 2, 8), T, vis).url, "https://www.sefaria.org/Mishnah_Berakhot.2.8");
  assert.equal(rl.deriveReferenceLink("W9002", num("W9002", 2, 9), T, vis), null);
  assert.equal(rl.deriveReferenceLink("W9003", num("W9003", 2, 3), T, vis).url, "https://www.sefaria.org/Jerusalem_Talmud_Berakhot.2.3");
  assert.equal(rl.deriveReferenceLink("W9003", num("W9003", 2, 4), T, vis), null);
  assert.equal(rl.deriveReferenceLink("W9004", bav("W9004", 2, "a"), T, vis).url, "https://www.sefaria.org/Berakhot.2a");
  assert.equal(rl.deriveReferenceLink("W9004", bav("W9004", 64, "a"), T, vis).url, "https://www.sefaria.org/Berakhot.64a");
  assert.equal(rl.deriveReferenceLink("W9004", bav("W9004", 64, "b"), T, vis), null);
  assert.equal(rl.deriveReferenceLink("W9004", bav("W9004", 1, "b"), T, vis), null);
  assert.equal(rl.deriveReferenceLink("W9004", num("W9004", 2), T, vis), null, "a numeric request never matches a Bavli structure");
  assert.equal(rl.deriveReferenceLink("W9002", bav("W9002", 2, "a"), T, vis), null, "a daf request never matches a chapter structure");
});

test("A5: strict validation of structures, slugs, requests and provider identity", () => {
  const ok = { slug: "Genesis", kind: "chapter-verse", chapters: [31] };
  const L = [landing("W9001")];
  const mk = (e, provider = "Sefaria") => ({ schema: "chavrusa-library-structures-1", provider, works: { W9001: e } });
  assert.ok(rl.deriveReferenceLink("W9001", num("W9001", 1, 31), mk(ok), L));
  for (const bad of [
    { ...ok, slug: "Genesis/../../evil" }, { ...ok, slug: "Gen esis" }, { ...ok, slug: "" }, { ...ok, slug: "a".repeat(81) }, { ...ok, slug: "https://evil.example/x" },
    { ...ok, chapters: [] }, { ...ok, chapters: [31, 0] }, { ...ok, chapters: [31, -1] }, { ...ok, chapters: [31.5] }, { ...ok, chapters: [31, "5"] }, { ...ok, chapters: null },
    { ...ok, kind: "chapter-other" }, { slug: "Genesis", kind: "amud", first: [2, "a"], last: [0, "b"] },
  ]) assert.equal(rl.deriveReferenceLink("W9001", num("W9001", 1), mk(bad), L), null, JSON.stringify(bad));
  assert.equal(rl.deriveReferenceLink("W9001", num("W9001", 1), mk(ok, "Chabad.org"), L), null, "table provider must be Sefaria");
  assert.equal(rl.deriveReferenceLink("W9001", num("W9001", 1, 1.5), mk(ok), L), null);
  assert.equal(rl.deriveReferenceLink("W9001", num("W9001", 1, 32), mk(ok), L), null);
  assert.equal(rl.deriveReferenceLink("W9001", num("W9001", 1, 1, 1), mk(ok), L), null, "three-part place");
  assert.equal(rl.deriveReferenceLink("W9001", { ...num("W9001", 1), section: "x" }, mk(ok), L), null);
  assert.equal(rl.deriveReferenceLink("W9001", { ...num("W9001", 1), portion: 2 }, mk(ok), L), null);
  assert.equal(rl.deriveReferenceLink("W9001", num("OTHER", 1), mk(ok), L), null, "request for another work");
  assert.equal(rl.deriveReferenceLink("UNKNOWN", num("UNKNOWN", 1), mk(ok), L), null);
  // Provider identity: needs a visible Sefaria landing of the same work whose slug equals the table's.
  assert.equal(rl.deriveReferenceLink("W9001", num("W9001", 1), mk(ok), []), null, "no visible landing (withdrawn): no link");
  assert.equal(rl.deriveReferenceLink("W9001", num("W9001", 1), mk(ok), [landing("OTHERWORK")]), null, "another work's landing does not count");
  assert.equal(rl.deriveReferenceLink("W9001", num("W9001", 1), mk({ ...ok, slug: "Exodus" }), L), null, "slug differs from the landing");
  const chabad = res("R-C", "Chabad.org", "text", { workId: "W9001", relationship: "work_landing" }, { url: "https://www.sefaria.org/Genesis" });
  assert.equal(rl.deriveReferenceLink("W9001", num("W9001", 1), mk(ok), [chabad]), null, "landing must be provider Sefaria");
  const lookalike = res("R-S", "Sefaria", "text", { workId: "W9001", relationship: "work_landing" }, { url: "https://www.sefaria.org.evil.example/Genesis" });
  assert.equal(rl.deriveReferenceLink("W9001", num("W9001", 1), mk(ok), [lookalike]), null, "landing host must be exactly www.sefaria.org");
});

test("A5: duplicate suppression only when a visible stored primary-text resource of the SAME provider is exact", () => {
  const L = landing("W9001");
  // Same provider, primary text, exact: the stored one stays, no Direct link.
  const stored = res("R1", "Sefaria", "text", { ...exact11 });
  assert.equal(view([L, stored], { ref: "1:1" }).derived, null);
  assert.ok(ids(view([L, stored], { ref: "1:1" }).byRelevance.exact).includes("R1"));
  // The same exact place at other verses: Direct link shows.
  assert.ok(view([L, stored], { ref: "1:2" }).derived);
  // A different provider never suppresses.
  const chabad = res("R2", "Chabad.org", "text", { ...exact11 });
  assert.ok(view([L, chabad], { ref: "1:1" }).derived);
  // Commentary, audio, video and lessons never suppress, even from Sefaria.
  const commentary = res("R3", "Sefaria", "text", { workId: "COM", relationship: "related_material", commentary: { baseWorkId: "W9001", commentator: "Rashi", baseScope: { scheme: "numeric", from: [1, 1], to: [1, 1] } } });
  const audio = res("R4", "Sefaria", "audio", { ...exact11 });
  const lesson = res("R5", "Sefaria", "text", { ...exact11, relationship: "lesson_on_reference" });
  for (const r of [commentary, audio, lesson]) assert.ok(view([L, r], { ref: "1:1" }).derived, r.id);
  // A stored exact resource whose edition is not chosen yet is not linked, so it cannot stand in for the Direct link.
  const ed1 = res("R6", "Sefaria", "text", { ...exact11, edition: "A" });
  const ed2 = res("R7", "Sefaria", "text", { ...exact11, edition: "B" });
  assert.ok(view([L, ed1, ed2], { ref: "1:1" }).derived, "edition not chosen: blocked");
  assert.equal(view([L, ed1, ed2], { ref: "1:1", ed: "A" }).derived, null, "edition chosen: visible exact stored text wins");
  // A stored resource hidden by the learner's filters does not suppress; a visible one does.
  const hidden = res("R8", "Sefaria", "text", { ...exact11 }, { language: "he" });
  assert.ok(view([L, hidden], { ref: "1:1", lang: ["en"] }).derived === null, "language filter hides the Direct link too (language unknown)");
});

test("A5: filters hide the Direct link like any unknown-language text; format counts, rankings and catalogue counts never change", () => {
  const L = landing("W9001");
  const a = view([L], { ref: "1:1" }, null);
  const b = view([L], { ref: "1:1" }, SYN);
  assert.ok(!a.derived && b.derived);
  assert.equal(b.ranked.length, a.ranked.length);
  assert.deepEqual(b.formatCounts, a.formatCounts);
  assert.deepEqual(ids(b.byRelevance.exact), ids(a.byRelevance.exact));
  assert.equal(view([L], { ref: "1:1", format: "audio" }).derived, null);
  assert.equal(view([L], { ref: "1:1", format: "video" }).derived, null);
  assert.ok(view([L], { ref: "1:1", format: "text" }).derived);
  assert.equal(view([L], { ref: "1:1", lang: ["en"] }).derived, null);
  assert.equal(view([], { ref: "1:1" }).derived, null, "no visible Sefaria landing: withdrawn safeguard");
  assert.equal(view([L], {}).derived, null, "no reference, no link");
  // The real catalogue: counts for a Sefer page are identical with and without the structure table.
  const w = cat.works.find((x) => x.id === "W0001");
  for (const ref of ["", "1", "1:1", "6:5", "50:26", "50:27"]) {
    const x = wv.buildWorkView(cat, w, { ref });
    const y = wv.buildWorkView(cat, w, { ref }, S);
    assert.equal(y.ranked.length, x.ranked.length, ref);
    assert.deepEqual(y.formatCounts, x.formatCounts, ref);
  }
});

test("A5: the Direct link is its own card: never in the catalogue, never colliding with catalogue or Learning Center ids", () => {
  const learning = read("../src/content/library/learning.json");
  const w = cat.works.find((x) => x.id === "W0001");
  const d = wv.buildWorkView(cat, w, { ref: "6:5" }, S).derived;
  assert.ok(d);
  assert.equal(d.resource.id, "derived:W0001:6:5");
  assert.ok(rl.isDerivedId(d.resource.id));
  assert.equal(d.relevance, "exact");
  assert.equal(d.resource.format, "text");
  assert.equal(d.resource.provider, "Sefaria");
  assert.ok(!cat.resources.some((r) => r.id === d.resource.id || r.id.startsWith("derived:")));
  assert.ok(!learning.entries.some((e) => e.id === d.resource.id || String(e.id).startsWith("derived:")));
  assert.ok(!/^[A-Za-z0-9-]{1,40}$/.test(d.resource.id), "can never pass the stored-id pattern used by withdrawals and bindings");
  assert.equal(wv.buildWorkView(cat, w, { ref: "6:5" }, S).ranked.some((i) => i.resource.id === d.resource.id), false);
});

test("A5: a verse inside a stored Parsha range gets a Direct link while the Parsha resource stays Partial (never mislabelled exact)", () => {
  const w = cat.works.find((x) => x.id === "W0001");
  const v = wv.buildWorkView(cat, w, { ref: "6:5" }, S);
  assert.equal(v.derived.resource.url, "https://www.sefaria.org/Genesis.6.5");
  assert.ok(v.byRelevance.partial.some((i) => i.resource.id === "R6100"));
  assert.ok(!v.byRelevance.exact.some((i) => i.resource.id === "R6100"));
  // Genesis 1:1 already has a stored exact Sefaria resource (R0003): no duplicate.
  assert.equal(wv.buildWorkView(cat, w, { ref: "1:1" }, S).derived, null);
  // Genesis 1 has a stored exact Chabad.org chapter and (since B34) a stored exact Sefaria one: no duplicate Direct link.
  const ch = wv.buildWorkView(cat, w, { ref: "1" }, S);
  assert.ok(ch.byRelevance.exact.some((i) => i.resource.provider === "Chabad.org"));
  assert.ok(ch.byRelevance.exact.some((i) => i.resource.provider === "Sefaria"));
  assert.equal(ch.derived, null);
});

test("approved wording: Direct link in all four locales, nothing else added", () => {
  assert.deepEqual(["en", "he", "fr", "es"].map((l) => draft[l].Library.directLink), ["Direct link", "קישור ישיר", "Lien direct", "Enlace directo"]);
});

test("catalogue: the five Chumash works are numeric so the Perek / Possuk boxes appear", () => {
  for (const id of CHUMASH) assert.equal(cat.works.find((w) => w.id === id).scheme, "numeric");
});

// ---------------- focused safeguards (integration review) ----------------
const gen = (id) => cat.resources.find((r) => r.id === id);

test("edition: a chosen edition hides the Direct link (it makes no edition claim); no choice keeps it", () => {
  const L = landing("W9001");
  const e1 = res("E1", "Chabad.org", "text", { workId: "W9001", relationship: "text_reference", edition: "A", scope: { scheme: "numeric", from: [2, 3], to: [2, 3] } });
  const e2 = res("E2", "Chabad.org", "text", { workId: "W9001", relationship: "text_reference", edition: "B", scope: { scheme: "numeric", from: [2, 4], to: [2, 4] } });
  assert.ok(view([L, e1, e2], { ref: "1:2" }).derived, "editions exist, none chosen");
  assert.equal(view([L, e1, e2], { ref: "1:2", ed: "A" }).derived, null, "edition A chosen");
  assert.ok(view([L, e1, e2], { ref: "1:2", ed: "not-an-edition" }).derived, "an invalid edition choice is ignored, as for stored resources");
});

test("withdrawn: a derived link never rebuilds an individually withdrawn destination", () => {
  const w = cat.works.find((x) => x.id === "W0001");
  const r0003 = gen("R0003"); // Genesis 1:1, Sefaria, exact
  const without = { ...cat, resources: cat.resources.filter((r) => r.id !== "R0003") };
  assert.ok(wv.buildWorkView(without, w, { ref: "1:1" }, S).derived, "sanity: once withdrawn, nothing stored remains and a link could be rebuilt");
  assert.equal(wv.buildWorkView(without, w, { ref: "1:1" }, S, [r0003]).derived, null, "same URL withdrawn: no link");
  const otherUrl = { ...r0003, url: "https://www.sefaria.org/Genesis.1.1?lang=bi" };
  assert.equal(wv.buildWorkView(without, w, { ref: "1:1" }, S, [otherUrl]).derived, null, "same Sefaria exact scope withdrawn under another URL: no link");
  assert.ok(wv.buildWorkView(without, w, { ref: "1:2" }, S, [r0003]).derived, "another place is unaffected");
  const chabad = { ...r0003, provider: "Chabad.org", url: "https://www.chabad.org/x" };
  assert.ok(wv.buildWorkView(without, w, { ref: "1:1" }, S, [chabad]).derived, "a withdrawn resource of another provider does not block Sefaria");
  assert.equal(rl.isWithdrawnDestination({ url: "https://www.sefaria.org/Genesis.1.1", scope: { scheme: "numeric", from: [1, 1], to: [1, 1] } }, "W0001", []), false);
});

test("learning centre: the synthetic card is a plain external anchor and no library code persists resource ids", () => {
  const files = [];
  const walk = (dir) => { for (const f of readdirSync(dir)) { const p = `${dir}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f)) files.push(p); } };
  const root = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  for (const d of ["lib/library", "app/[locale]/library", "components/library"]) walk(`${root}${d}`);
  assert.ok(files.length > 10);
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    assert.ok(!/supabase|localStorage|sessionStorage|indexedDB|document\.cookie|["']use server["']|\bfetch\(|cookies\(/.test(src), `${f} must not persist or send library state`);
  }
  // Learning entries have their own ids (L-...), never catalogue ids and never derived ids.
  const learning = read("../src/content/library/learning.json");
  assert.ok(learning.entries.every((e) => !rl.isDerivedId(e.id) && /^L-/.test(e.id)));
});

test("schema and runtime inputs are validated strictly", () => {
  const good = { schema: "chavrusa-library-structures-1", provider: "Sefaria", works: { W0001: { slug: "Genesis", kind: "chapter-verse", chapters: [31, 25] } } };
  const L = [landing("W0001")];
  const link = (s, req = num("W0001", 1, 31)) => rl.deriveReferenceLink("W0001", req, s, L);
  assert.ok(link(good));
  assert.ok(rl.validStructures(good) && rl.validStructures(S));
  for (const bad of [
    null, [], "x", {}, { ...good, schema: "other" }, { ...good, schema: undefined }, { ...good, provider: "Chabad.org" }, { ...good, works: null }, { ...good, works: [] }, { ...good, works: {} },
    { ...good, works: { nope: good.works.W0001 } }, { ...good, works: { W0001: good.works.W0001, W0002: { slug: "x y", kind: "chapter-verse", chapters: [1] } } },
    { ...good, works: { W0001: { ...good.works.W0001, chapters: [31, 25, 0] } } }, { ...good, works: { W0001: { ...good.works.W0001, extra: 1, kind: "verse" } } },
  ]) { assert.equal(rl.validStructures(bad), false, JSON.stringify(bad)); assert.equal(rl.deriveReferenceLink("W0001", num("W0001", 1), bad, L), null); }
  // prototype keys never name a structure
  for (const id of ["__proto__", "constructor", "toString", "hasOwnProperty"]) assert.equal(rl.checkRequest(id, { scheme: "numeric", workId: id, parts: [1] }, good).ok, false, id);
  // runtime request inputs
  const R = (o) => ({ scheme: "numeric", workId: "W0001", parts: [1], ...o });
  for (const bad of [
    R({ parts: [] }), R({ parts: [1, 2, 3] }), R({ parts: [0] }), R({ parts: [-1] }), R({ parts: [NaN] }), R({ parts: [Infinity] }), R({ parts: [1e21] }), R({ parts: [10000] }), R({ parts: ["1"] }), R({ parts: [1.5] }), R({ parts: null }), R({ parts: undefined }),
    R({ workId: undefined }), R({ workId: "../W0001" }), R({ workId: "W0001/../x" }), R({ scheme: "other" }), { scheme: "bavli", workId: "W0001", daf: 2, amud: "c" }, { scheme: "bavli", workId: "W0001", daf: 2.5, amud: "a" }, null, undefined, "1:1", 5,
  ]) assert.equal(rl.validRequest(bad), false, JSON.stringify(bad));
  assert.equal(link(good, R({ parts: [1, 1e21] })), null);
  assert.equal(link(good, R({ parts: [1, 31, 1] })), null);
  assert.ok(rl.validRequest(R({ parts: [3, 7] })) && rl.validRequest({ scheme: "bavli", workId: "W0001", daf: 2, amud: "a" }));
});

test("live-check classification: explicit provider rejection is not a transient failure", async () => {
  const { classify } = await import("./verify-structures-live.mjs");
  assert.equal(classify(404, { error: "We have no text for Genesis 50:27." }), "rejected");
  assert.equal(classify(400, { error: "Invalid reference" }), "rejected");
  assert.equal(classify(200, { versions: [{ text: ["In the beginning"] }] }), "text");
  assert.equal(classify(200, { versions: [{ text: [] }], error: "no text" }), "rejected");
  for (const [st, body] of [[429, null], [500, null], [502, { error: "bad gateway" }], [503, null], [504, null], [404, null], [404, "<html>"], [200, null], [200, { versions: [] }], [0, null]]) assert.equal(classify(st, body), "transient", `${st}`);
});

test("B34 decision: R6151 and R6152 keep both chapter and Parsha navigation working for Deuteronomy 31 and 32 (R6838 / R6839 omitted)", () => {
  const w = cat.works.find((x) => x.id === "W0005");
  for (const [rid, ch, last, slug] of [["R6151", 31, 30, "vayeilech"], ["R6152", 32, 52, "haazinu"]]) {
    const v = wv.buildWorkView(cat, w, { ref: String(ch) }, S);
    assert.ok(v.byRelevance.exact.some((i) => i.resource.id === rid), `${rid} is the exact stored chapter ${ch}`);
    assert.equal(v.derived, null, `chapter ${ch}: stored Sefaria exact, no duplicate Direct link`);
    const verse = wv.buildWorkView(cat, w, { ref: `${ch}:${last}` }, S);
    assert.ok(verse.derived, `verse ${ch}:${last} still gets a Direct link (the chapter is only Partial)`);
    assert.ok(wv.buildWorkView(cat, w, { ref: `${ch}:${last + 1}` }, S).refStatus === "out-of-range");
    const parsha = ps.parshiyosOf("W0005").find((p) => (p.slug ?? "").includes(slug) || JSON.stringify(p).toLowerCase().includes(slug));
    assert.ok(parsha, `parsha ${slug} exists`);
    assert.equal(ps.scopeWithinParsha(gen(rid).associations[0].scope, parsha), true, `${rid} stays inside its Parsha`);
  }
});

test("whole-chapter stored text (B34 shape: first to last verified verse) is the exact chapter; anything shorter or different is not promoted", () => {
  const L = landing("W9001");
  const ch = (id, to, extra = {}, prov = "Sefaria") => res(id, prov, "text", { workId: "W9001", relationship: "text_reference", scope: { scheme: "numeric", from: [1, 1], to: [1, to] }, ...extra }, { url: `https://www.sefaria.org/Genesis.1${id === "C1" ? "" : "x" + id}` });
  const whole = ch("C1", 31);
  const v = view([L, whole], { ref: "1" });
  assert.deepEqual(ids(v.byRelevance.exact), ["C1"], "whole chapter is exact");
  assert.equal(v.derived, null, "so no duplicate Direct link");
  assert.equal(view([L, whole], { ref: "1" }, null).ranked.length, v.ranked.length, "ranking size unchanged");
  assert.ok(view([L, whole], { ref: "1:5" }).derived, "a verse inside it still gets a Direct link");
  assert.deepEqual(ids(view([L, whole], { ref: "1:5" }).byRelevance.partial), ["C1"]);
  for (const [name, r] of [["30 verses", ch("C2", 30)], ["32 verses", ch("C3", 32)], ["lesson", ch("C5", 31, { relationship: "lesson_on_reference" })], ["other chapter", res("C6", "Sefaria", "text", { workId: "W9001", relationship: "text_reference", scope: { scheme: "numeric", from: [2, 1], to: [2, 25] } })]]) {
    const w = view([L, r], { ref: "1" });
    assert.ok(w.derived, `${name}: nothing stored is the exact chapter, so the Direct link shows`);
    assert.ok(!ids(w.byRelevance.exact).includes(r.id), `${name} must not be promoted to exact`);
  }
  // A whole chapter from another provider is the exact chapter too, but it never replaces the Sefaria Direct link.
  const chabad = view([L, ch("C4", 31, {}, "Chabad.org")], { ref: "1" });
  assert.deepEqual(ids(chabad.byRelevance.exact), ["C4"]);
  assert.ok(chabad.derived);
  // real catalogue: R6151 / R6152 (Vayeilech / Ha'azinu) are the exact chapters 31 / 32, Direct link suppressed
  const w = cat.works.find((x) => x.id === "W0005");
  for (const [c, rid] of [[31, "R6151"], [32, "R6152"]]) {
    const x = wv.buildWorkView(cat, w, { ref: String(c) }, S);
    assert.ok(ids(x.byRelevance.exact).includes(rid), rid);
    assert.equal(x.derived, null);
  }
});
