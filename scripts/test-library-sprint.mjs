// Language sidecar, Chabad.org chapter / Siman links and library organization.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const json = (p) => JSON.parse(readFileSync(new URL(`../src/content/library/${p}`, import.meta.url), "utf8"));
const cat = json("catalogue.json");
const languages = json("languages.json");
const chabad = json("chabad-structures.json");
const byId = new Map(cat.resources.map((r) => [r.id, r]));

test("every language entry names a catalogue resource at its exact current address", () => {
  const entries = Object.entries(languages.languages);
  assert.equal(entries.length, 3820);
  for (const [id, [url, codes]] of entries) {
    assert.equal(byId.get(id)?.url, url, id);
    assert.ok(codes.length >= 1 && codes.length <= 5 && codes.every((c) => /^[a-z]{2}$/.test(c)) && new Set(codes).size === codes.length, id);
  }
});

test("no audio or video resource is given a language (none was verified)", () => {
  for (const id of Object.keys(languages.languages)) assert.ok(!["audio", "video"].includes(byId.get(id).format), id);
});

test("Chabad.org table: whole chapters or Simanim only, complete and unique", () => {
  const sizes = { W0001: 50, W0002: 40, W0003: 27, W0004: 36, W0005: 34, W0006: 24, W0040: 9, W0179: 221 };
  assert.deepEqual(Object.fromEntries(Object.entries(chabad.works).map(([k, v]) => [k, v.ids.length])), sizes);
  for (const { kind, ids } of Object.values(chabad.works)) {
    assert.equal(kind, "chapter");
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.every((n) => Number.isSafeInteger(n) && n > 0));
  }
});

test("stored Chabad.org resources never disagree with the table for the same place", () => {
  const url = (w, n) => `https://www.chabad.org/torah-texts/${chabad.works[w].ids[n - 1]}`;
  for (const r of cat.resources) {
    const m = /^https:\/\/www\.chabad\.org\/torah-texts\/(\d+)/.exec(r.url);
    if (!m) continue;
    for (const a of r.associations) {
      const s = a.scope;
      // A named other edition (Daily Studies in Chitas) is a different page of the same place.
      if (a.edition || !chabad.works[a.workId] || !s || s.scheme !== "numeric" || s.from.length !== 1 || s.to?.[0] !== s.from[0]) continue;
      assert.ok(r.url.startsWith(url(a.workId, s.from[0])), `${r.id} differs from the table`);
    }
  }
});

// ---------------- behaviour on real data ----------------
const { register } = await import("node:module");
const hook = 'export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(s.startsWith(".")&&!/\\.[a-z]+$/.test(s))return n(s+".ts",c);throw e}}';
register(`data:text/javascript,${encodeURIComponent(hook)}`, import.meta.url);
const { deriveChabadLink } = await import("../src/lib/library/chabadlinks.ts");
const { applyLanguages } = await import("../src/lib/library/languagedata.ts");
const req = (workId, ...parts) => ({ workId, scheme: "numeric", parts });

test("Chabad.org link: exact Siman or Perek only", () => {
  assert.equal(deriveChabadLink("W0179", req("W0179", 2), chabad).url, "https://www.chabad.org/torah-texts/4297847");
  // Ids are not consecutive: Chapter 6 is 8171 and Chapter 7 is 8170 (Chapter 6 checked in a browser).
  assert.equal(deriveChabadLink("W0001", req("W0001", 6), chabad).url, "https://www.chabad.org/torah-texts/8171");
  assert.equal(deriveChabadLink("W0001", req("W0001", 7), chabad).url, "https://www.chabad.org/torah-texts/8170");
  for (const bad of [req("W0001", 6, 5), req("W0179", 222), req("W0179", 0), req("W0007", 1), req("W0001", 51)]) assert.equal(deriveChabadLink(bad.workId, bad, chabad), null, JSON.stringify(bad));
  assert.equal(deriveChabadLink("W0001", req("W0001", 1), { ...chabad, provider: "Other" }), null);
});

test("Chabad.org link: a withdrawn page is not rebuilt under its other address", () => {
  const r0001 = byId.get("R0001");
  assert.equal(deriveChabadLink("W0001", req("W0001", 1), chabad, [r0001]), null);
  assert.ok(deriveChabadLink("W0001", req("W0001", 2), chabad, [r0001]));
});

test("languages apply only at the verified address", () => {
  const out = applyLanguages(cat, languages);
  assert.equal(out.resources.filter((r) => r.language || r.languages?.length).length, 3820);
  assert.equal(cat.resources.filter((r) => r.language || r.languages?.length).length, 0, "input not mutated");
  const [id] = Object.keys(languages.languages);
  const moved = applyLanguages({ ...cat, resources: [{ ...byId.get(id), url: "https://example.org/other" }] }, languages);
  assert.equal(moved.resources[0].language, null);
});
