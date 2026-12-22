// Language sidecar, Chabad.org chapter / Siman links and library organization.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const json = (p) => JSON.parse(readFileSync(new URL(`../src/content/library/${p}`, import.meta.url), "utf8"));
const cat = json("catalogue.json");
const sidecar = json("languages.json");
const approvals = json("language-approvals.json");
const languages = { languages: Object.assign({}, ...Object.values(sidecar.batches)) };
const { loadLib } = await import("./library-ts.mjs");
const lang = loadLib("languagedata");
const approve = (names, rejected = []) => ({ schema: "chavrusa-library-language-approvals-1", rejected, approved: names.map((batch) => ({ batch, digest: lang.batchDigest(sidecar.batches[batch]), approvedBy: "test", approvedOn: "2026-12-17" })) });
const everything = approve(Object.keys(sidecar.batches));
const chabad = json("chabad-structures.json");
const byId = new Map(cat.resources.map((r) => [r.id, r]));

test("every language entry names a catalogue resource at its exact current address", () => {
  const entries = Object.entries(languages.languages);
  assert.equal(entries.length, 5834);
  for (const [id, [url, codes]] of entries) {
    assert.equal(byId.get(id)?.url, url, id);
    assert.ok(codes.length >= 1 && codes.length <= 5 && codes.every((c) => /^[a-z]{2}$/.test(c)) && new Set(codes).size === codes.length, id);
  }
});

test("an audio or video resource is given a language only by the verified media batch", () => {
  for (const id of Object.keys(languages.languages)) {
    if (["audio", "video"].includes(byId.get(id).format)) assert.ok(id in { ...sidecar.batches["LANG-10-media-verified"], ...sidecar.batches["LANG-11-media-batch04"], ...sidecar.batches["LANG-12-media-batch05"] }, id);
  }
});

test("Chabad.org tables: whole Perakim, Simanim or single-page amudim only, unique", () => {
  const all = Object.values(chabad.works);
  assert.equal(all.filter((e) => e.kind === "chapter").length, 143); // includes Mishnah Berurah
  assert.equal(all.filter((e) => e.kind === "sections").length, 5);
  assert.equal(all.filter((e) => e.kind === "amud").length, 37);
  const every = [];
  for (const e of all) every.push(...(e.sections ? Object.values(e.sections).flat().filter((n) => n !== null) : Object.values(e.ids)));
  assert.ok(every.every((n) => Number.isSafeInteger(n) && n > 0));
  assert.equal(new Set(every).size, every.length, "no leaf serves two places");
});

test("stored Chabad.org resources never disagree with the table for the same place", () => {
  const url = (w, n) => `https://www.chabad.org/torah-texts/${chabad.works[w].ids[n - 1]}`;
  for (const r of cat.resources) {
    const m = /^https:\/\/www\.chabad\.org\/torah-texts\/(\d+)/.exec(r.url);
    if (!m) continue;
    for (const a of r.associations) {
      const s = a.scope;
      // A named other edition (Daily Studies in Chitas) is a different page of the same place.
      if (a.edition || chabad.works[a.workId]?.kind !== "chapter" || !s || s.scheme !== "numeric" || s.from.length !== 1 || s.to?.[0] !== s.from[0]) continue;
      assert.ok(r.url.startsWith(url(a.workId, s.from[0])), `${r.id} differs from the table`);
    }
  }
});

// ---------------- behaviour on real data ----------------
const { register } = await import("node:module");
const hook = 'export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(s.startsWith(".")&&!/\\.[a-z]+$/.test(s))return n(s+".ts",c);throw e}}';
register(`data:text/javascript,${encodeURIComponent(hook)}`, import.meta.url);
const { deriveChabadLink } = await import("../src/lib/library/chabadlinks.ts");
const { applyLanguages } = lang;
const req = (workId, ...parts) => ({ workId, scheme: "numeric", parts });

test("Chabad.org link: exact Siman or Perek only", () => {
  assert.equal(deriveChabadLink("W0179", req("W0179", 2), chabad).url, "https://www.chabad.org/torah-texts/4297847");
  // Ids are not consecutive: Chapter 6 is 8171 and Chapter 7 is 8170 (Chapter 6 checked in a browser).
  assert.equal(deriveChabadLink("W0001", req("W0001", 6), chabad).url, "https://www.chabad.org/torah-texts/8171");
  assert.equal(deriveChabadLink("W0001", req("W0001", 7), chabad).url, "https://www.chabad.org/torah-texts/8170");
  for (const bad of [req("W0001", 6, 5), req("W0179", 222), req("W0179", 0), req("W0144", 1), req("W0001", 51)]) assert.equal(deriveChabadLink(bad.workId, bad, chabad), null, JSON.stringify(bad));
  assert.equal(deriveChabadLink("W0001", req("W0001", 1), { ...chabad, provider: "Other" }), null);
});

test("Chabad.org link: a withdrawn page is not rebuilt under its other address", () => {
  const r0001 = byId.get("R0001");
  assert.equal(deriveChabadLink("W0001", req("W0001", 1), chabad, [r0001]), null);
  assert.ok(deriveChabadLink("W0001", req("W0001", 2), chabad, [r0001]));
});

test("languages apply only at the verified address", () => {
  const out = applyLanguages(cat, sidecar, everything);
  assert.equal(out.resources.filter((r) => r.language || r.languages?.length).length, 5834);
  assert.equal(cat.resources.filter((r) => r.language || r.languages?.length).length, 0, "input not mutated");
  const [id] = Object.keys(languages.languages);
  const moved = applyLanguages({ ...cat, resources: [{ ...byId.get(id), url: "https://example.org/other" }] }, sidecar, everything);
  assert.equal(moved.resources[0].language, null);
});

const S = json("structures.json");
const rl = await import("../src/lib/library/referencelinks.ts");
const wv = await import("../src/lib/library/workview.ts");
const bav = (workId, daf, amud) => ({ workId, scheme: "bavli", daf, amud });
const work = (id) => ({ ...cat.works.find((w) => w.id === id), scheme: cat.works.find((w) => w.id === id).scheme ?? "numeric" });
const view = (id, q) => wv.buildWorkView(cat, work(id), q, S, [], chabad);

test("Bavli: amud links from both providers; an absent or two-page amud is never presented as exact", () => {
  assert.equal(rl.deriveReferenceLink("W0041", bav("W0041", 2, "a"), S, cat.resources).url, "https://www.sefaria.org/Berakhot.2a");
  assert.ok(deriveChabadLink("W0041", bav("W0041", 2, "a"), chabad));
  assert.equal(rl.deriveReferenceLink("W0082", bav("W0082", 33, "b"), S, cat.resources), null, "Nazir 33b");
  assert.equal(deriveChabadLink("W0082", bav("W0082", 33, "b"), chabad), null);
  const split = [];
  for (const [id, e] of Object.entries(S.works)) {
    if (e.kind !== "amud") continue;
    for (let daf = e.first[0]; daf <= e.last[0]; daf++) for (const amud of ["a", "b"]) {
      if (rl.checkRequest(id, bav(id, daf, amud), S).ok && !chabad.works[id].ids[daf + amud]) split.push([id, daf, amud]);
    }
  }
  assert.ok(split.length > 100, "two-page amudim exist");
  for (const [id, daf, amud] of split.slice(0, 40)) assert.equal(deriveChabadLink(id, bav(id, daf, amud), chabad), null);
});

test("Every chapter of Tanach and Mishnah resolves on Sefaria, and on Chabad.org where listed", () => {
  for (const [id, e] of Object.entries(S.works)) {
    if (e.kind === "amud" || e.kind === "sections") continue;
    for (let c = 1; c <= e.chapters.length; c++) {
      assert.ok(rl.deriveReferenceLink(id, req(id, c), S, cat.resources), id + " " + c);
      if (chabad.works[id]) assert.ok(deriveChabadLink(id, req(id, c), chabad), "chabad " + id + " " + c);
    }
    if (chabad.works[id]) assert.equal(chabad.works[id].ids.length, e.chapters.length, id);
  }
});

test("derived links under filters: hidden when a language is selected (none is claimed) and outside their format", () => {
  const plain = view("W0007", { ref: "3" });
  assert.ok(plain.derived || plain.derivedChabad);
  for (const q of [{ ref: "3", lang: ["en"] }, { ref: "3", lang: ["he"] }, { ref: "3", format: "audio" }, { ref: "3", format: "video" }]) {
    const v = view("W0007", q);
    assert.equal(v.derived, null, JSON.stringify(q));
    assert.equal(v.derivedChabad, null, JSON.stringify(q));
  }
  const text = view("W0007", { ref: "3", format: "text" });
  assert.equal(Boolean(text.derivedChabad), Boolean(plain.derivedChabad));
});

test("derived links under an edition choice: a Direct link makes no edition claim, so it steps aside", () => {
  const w = work("W0001");
  const base = wv.buildWorkView(cat, w, { ref: "1" }, S, [], chabad);
  for (const ed of (base.editions ?? []).map((e) => (typeof e === "string" ? e : e.id ?? e.edition ?? e.key)).filter(Boolean)) {
    const v = wv.buildWorkView(cat, w, { ref: "1", ed }, S, [], chabad);
    assert.equal(v.derived, null, ed);
    assert.equal(v.derivedChabad, null, ed);
  }
});

test("withdrawn Sefaria chapter or Chabad.org page is never rebuilt", () => {
  const url = rl.deriveReferenceLink("W0007", req("W0007", 3), S, cat.resources).url;
  const gone = { id: "X1", provider: "Sefaria", url, title: "t", format: "text", associations: [], order: 0 };
  assert.equal(rl.deriveReferenceLink("W0007", req("W0007", 3), S, cat.resources, [gone]), null);
  const id = chabad.works.W0007.ids[2];
  for (const u of [`https://www.chabad.org/library/bible_cdo/aid/${id}/jewish/Chapter-3.htm`, `https://www.chabad.org/torah-texts/${id}`, `https://www.chabad.org/torah-texts/${id}/x?y=1`]) {
    assert.equal(deriveChabadLink("W0007", req("W0007", 3), chabad, [{ ...gone, provider: "Chabad.org", url: u }]), null, u);
  }
});

test("content exposure: the sidecars hold only addresses and codes already public in the catalogue or provider navigation", () => {
  const urls = new Set(cat.resources.map((r) => r.url));
  const ids = new Set(cat.resources.map((r) => r.id));
  for (const [id, [u, codes]] of Object.entries(languages.languages)) assert.ok(ids.has(id) && urls.has(u) && codes.every((c) => /^[a-z]{2}$/.test(c)), id);
  assert.deepEqual(Object.keys(sidecar).sort(), ["_note", "batches", "schema"]);
  assert.deepEqual(Object.keys(chabad).sort(), ["provider", "schema", "works"]);
  for (const [id, e] of Object.entries(chabad.works)) {
    assert.ok(cat.works.some((w) => w.id === id), id);
    assert.deepEqual(Object.keys(e).sort(), [e.sections ? "kind" : "ids", e.sections ? "sections" : "kind"]);
  }
  for (const [id, e] of Object.entries(S.works)) assert.ok(cat.works.some((w) => w.id === id) && /^[A-Za-z0-9_,'()%-]+$/.test(e.slug), id);
});

test("Tanya needs its section; Mishnah Berurah links only listed Orach Chayim Simanim", () => {
  const t = (n, section) => deriveChabadLink("W0140", { ...req("W0140", n), ...(section ? { section } : {}) }, chabad);
  assert.equal(t(1, "Likutei Amarim").url, "https://www.chabad.org/torah-texts/7880");
  assert.equal(t(1), null, "no section, no link");
  assert.equal(t(13, "Shaar Hayichud Vehaemunah"), null);
  assert.equal(t(54, "Likutei Amarim"), null);
  assert.notEqual(t(12, "Iggeres Hateshuvah").url, t(12, "Shaar Hayichud Vehaemunah").url);
  assert.equal(deriveChabadLink("W0001", { ...req("W0001", 1), section: "Likutei Amarim" }, chabad), null);
  const n = chabad.works.W0180.ids.length;
  assert.ok(deriveChabadLink("W0180", req("W0180", n), chabad));
  assert.equal(deriveChabadLink("W0180", req("W0180", n + 1), chabad), null);
});

test("the sidecar is exactly the reviewable batches, with no record twice and nothing held", async () => {
  const { readdirSync } = await import("node:fs");
  const dir = new URL("../docs/library-language-batches/", import.meta.url);
  const want = {};
  let held = [], total = 0;
  for (const f of readdirSync(dir).filter((x) => /^LANG-.*\.json$/.test(x))) {
    const b = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    if (b.batch === "LANG-HOLD") held = b.entries;
    else {
      want[b.batch] = Object.fromEntries(b.entries.map((e) => {
        const codes = e.languages ?? [e.language];
        const partial = Object.keys(e.partial ?? {}).filter((c) => !codes.includes(c)).sort();
        return [e.resourceId, partial.length ? [e.url, codes, partial] : [e.url, codes]];
      }));
      total += b.entries.length;
    }
  }
  assert.deepEqual(sidecar.batches, want);
  assert.equal(Object.keys(languages.languages).length, total, "no resource is in two batches");
  assert.ok(held.length > 0);
  for (const e of held) assert.equal(languages.languages[e.resourceId], undefined, e.resourceId);
});
const { applySections } = await import("../src/lib/library/sectiondata.ts");
const sectionScopes = json("section-scopes.json");
const sreq = (workId, parts, section) => ({ workId, scheme: "numeric", parts, ...(section ? { section } : {}) });
const PARTS = ["Orach Chaim", "Yoreh Deah", "Even HaEzer", "Choshen Mishpat"];

test("sectioned works: every listed Siman resolves inside its own section, and never without one", () => {
  let chabadLinks = 0, sefariaLinks = 0;
  for (const id of ["W0178", "W0182", "W0181", "W0143"]) {
    assert.equal(deriveChabadLink(id, sreq(id, [1]), chabad), null, "no section, no link");
    assert.equal(rl.deriveReferenceLink(id, sreq(id, [1]), S, cat.resources), null);
    for (const [name, part] of Object.entries(S.works[id].sections)) {
      part.chapters.forEach((n, i) => {
        const c = deriveChabadLink(id, sreq(id, [i + 1], name), chabad);
        if (!n) return assert.equal(rl.deriveReferenceLink(id, sreq(id, [i + 1], name), S, cat.resources), null);
        if (c) { chabadLinks++; assert.equal(c.scope.section, name); }
        const l = rl.deriveReferenceLink(id, sreq(id, [i + 1], name), S, cat.resources);
        if (l) sefariaLinks++;
      });
    }
  }
  assert.ok(chabadLinks > 5000, String(chabadLinks));
  assert.ok(sefariaLinks > 4000, String(sefariaLinks));
});

test("Se'if: within the verified count only; Tur has Siman only", () => {
  const n = S.works.W0181.sections["Orach Chaim"].chapters[0];
  assert.equal(rl.deriveReferenceLink("W0181", sreq("W0181", [1, n], "Orach Chaim"), S, cat.resources).url, `https://www.sefaria.org/Arukh_HaShulchan,_Orach_Chaim.1.${n}`);
  assert.equal(rl.deriveReferenceLink("W0181", sreq("W0181", [1, n + 1], "Orach Chaim"), S, cat.resources), null);
  assert.equal(rl.deriveReferenceLink("W0182", sreq("W0182", [1, 1], "Orach Chaim"), S, cat.resources), null);
  assert.equal(deriveChabadLink("W0181", sreq("W0181", [1, 1], "Orach Chaim"), chabad), null, "Chabad.org pages are whole Simanim");
});

test("Shulchan Aruch on Sefaria only where the catalogue itself shows that section's page", () => {
  assert.ok(rl.deriveReferenceLink("W0178", sreq("W0178", [1, 1], "Orach Chaim"), S, cat.resources));
  assert.equal(rl.deriveReferenceLink("W0178", sreq("W0178", [1], "Yoreh Deah"), S, cat.resources), null, "no stored Yoreh Deah page");
  assert.equal(rl.deriveReferenceLink("W0178", sreq("W0178", [1], "Orach Chaim"), S, []), null);
  assert.ok(deriveChabadLink("W0178", sreq("W0178", [87], "Yoreh Deah"), chabad));
  assert.equal(deriveChabadLink("W0178", sreq("W0178", [169], "Yoreh Deah"), chabad), null);
});

test("a withdrawn page blocks only its own section", () => {
  const gone = { id: "X2", provider: "Chabad.org", url: "https://example.org/x", title: "t", format: "text", order: 0, associations: [{ workId: "W0178", relationship: "text_reference", scope: { scheme: "numeric", from: [1], to: [1], section: "Orach Chaim" } }] };
  assert.equal(deriveChabadLink("W0178", sreq("W0178", [1], "Orach Chaim"), chabad, [gone]), null);
  assert.ok(deriveChabadLink("W0178", sreq("W0178", [1], "Yoreh Deah"), chabad, [gone]));
});

test("stored numbered resources keep their place: section added in memory, at the recorded address only", () => {
  const out = applySections(cat, S, sectionScopes);
  const of = (p, id) => p.resources.find((r) => r.id === id).associations.find((a) => a.scope?.scheme === "numeric").scope.section;
  assert.equal(of(out, "R0338"), "Yoreh Deah");
  assert.equal(of(out, "R0031"), "Orach Chaim");
  assert.equal(of(cat, "R0338"), undefined, "input not mutated");
  assert.deepEqual(out.works.find((w) => w.id === "W0178").sections, PARTS);
  const moved = applySections({ ...cat, resources: [{ ...byId.get("R0338"), url: "https://example.org/other" }] }, S, sectionScopes);
  assert.equal(moved.resources[0].associations[0].scope.section, undefined);
  const numbered = out.resources.filter((r) => r.associations.some((a) => ["W0178", "W0182", "W0181", "W0143"].includes(a.workId) && a.scope?.scheme === "numeric" && !a.scope.section));
  assert.deepEqual(numbered.map((r) => r.id), [], "no numbered resource is left outside a section");
});

const stated = (p) => p.resources.filter((r) => r.language || r.languages?.length).length;

test("publication gate: as committed, the owner approved every batch at its exact digest and all of it shows", () => {
  assert.deepEqual(approvals.approved.map((a) => a.batch).sort(), Object.keys(sidecar.batches).sort());
  for (const a of approvals.approved) assert.equal(a.digest, lang.batchDigest(sidecar.batches[a.batch]), a.batch);
  assert.equal(stated(lang.applyLanguages(cat, sidecar, approvals)), 5834);
});

test("publication gate: only the named, unaltered batch shows; rejected, missing and malformed approvals show nothing extra", () => {
  const [first, second] = Object.keys(sidecar.batches);
  const ids = Object.keys(sidecar.batches[first]);
  assert.equal(stated(lang.applyLanguages(cat, sidecar, approve([first]))), ids.length);
  assert.equal(stated(lang.applyLanguages(cat, sidecar, approve([first], [ids[0]]))), ids.length - 1, "a rejected record stays hidden");
  const edited = { ...sidecar, batches: { ...sidecar.batches, [first]: { ...sidecar.batches[first], [ids[0]]: [sidecar.batches[first][ids[0]][0], ["fr"]] } } };
  assert.equal(stated(lang.applyLanguages(cat, edited, approve([first]))), 0, "edited after approval");
  for (const bad of [null, {}, { ...approve([first]), schema: "x" }, { ...approve([first]), approved: [{ batch: first, digest: "0" }] }, { ...approve([second]), approved: [{ ...approve([second]).approved[0], approvedBy: "" }] }, { ...approve([first]), rejected: null }]) {
    assert.equal(stated(lang.applyLanguages(cat, sidecar, bad)), 0, JSON.stringify(bad)?.slice(0, 80));
  }
});

test("publication gate: a withdrawn resource gains nothing", () => {
  const [first] = Object.keys(sidecar.batches);
  const id = Object.keys(sidecar.batches[first])[0];
  const without = { ...cat, resources: cat.resources.filter((r) => r.id !== id) };
  assert.ok(!lang.applyLanguages(without, sidecar, approve([first])).resources.some((r) => r.id === id));
});

test("partial translations are named apart and never filtered or counted", () => {
  const out = applyLanguages(cat, sidecar, everything);
  const view = loadLib("language");
  const partial = out.resources.filter((r) => r.partialLanguages);
  assert.ok(partial.length > 0);
  for (const r of partial) for (const code of r.partialLanguages) {
    assert.ok(!view.languagesOf(r).includes(code), r.id);
    assert.equal(view.filterByLanguage([{ resource: r }], [code]).length, 0, r.id);
  }
  const facets = view.languageFacets(out.resources);
  const without = view.languageFacets(out.resources.map(({ partialLanguages: _, ...r }) => r));
  assert.deepEqual(facets, without);
  assert.equal(applyLanguages(cat, sidecar, approve([])).resources.filter((r) => r.partialLanguages).length, 0, "nothing without approval");
  console.log("records with a partial translation:", partial.length);
});
