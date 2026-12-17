// Language batches (docs/library-language-batches): applied in memory they must validate, never
// widen a claim beyond the evidence, and keep language filters truthful. Nothing is written.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const val = loadLib("validate");
const lang = loadLib("language");
const dir = new URL("../docs/library-language-batches/", import.meta.url);
const cat = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));
const files = readdirSync(dir).filter((f) => f.startsWith("LANG-") && f.endsWith(".json"));
const batches = files.map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
const approved = batches.filter((b) => b.batch !== "LANG-HOLD");

test("batches: unique resources, url matches the catalogue, nothing held, only unset resources", () => {
  const seen = new Set();
  const byId = new Map(cat.resources.map((r) => [r.id, r]));
  for (const b of approved) for (const e of b.entries) {
    assert.ok(!seen.has(e.resourceId), `${e.resourceId} in two batches`); seen.add(e.resourceId);
    const r = byId.get(e.resourceId);
    assert.ok(r, e.resourceId);
    assert.equal(r.url, e.url);
    assert.ok(!e.holdReason);
    assert.ok((e.language === null) !== (e.languages === null), `${e.resourceId}: exactly one of language / languages`);
  }
  for (const e of batches.find((b) => b.batch === "LANG-HOLD").entries) assert.ok(e.holdReason && !seen.has(e.resourceId));
});

test("applied in memory: validates, languages are valid sets, filters match only verified languages", () => {
  const p = JSON.parse(JSON.stringify(cat));
  const byId = new Map(p.resources.map((r) => [r.id, r]));
  const want = new Map();
  for (const b of approved) for (const e of b.entries) {
    const r = byId.get(e.resourceId);
    r.language = e.language; if (e.languages) r.languages = e.languages;
    want.set(r.id, e.language ? [e.language] : e.languages);
    p.release.bindings[r.id] = val.bindingOf(r);
  }
  assert.deepEqual(val.validateProjection(p, { requireRelease: true }), []);
  for (const r of p.resources) {
    const set = lang.languagesOf(r);
    if (!want.has(r.id)) { assert.deepEqual(set, []); continue; } // unset stays unset
    assert.deepEqual(set, want.get(r.id));
  }
  for (const code of ["he", "en", "fr", "es", "yi"]) {
    const items = p.resources.map((resource) => ({ resource }));
    for (const i of lang.filterByLanguage(items, [code])) assert.ok(want.get(i.resource.id)?.includes(code), `${i.resource.id} matched ${code} without evidence`);
  }
  assert.equal(lang.filterByLanguage(p.resources.map((resource) => ({ resource })), []).length, p.resources.length, "All languages keeps everything");
});
