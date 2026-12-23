import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const { applyAramaic } = loadLib("languagedata");
const file = JSON.parse(readFileSync(new URL("../src/content/library/aramaic-targumim.json", import.meta.url), "utf8"));
const cat = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));

test("Aramaic sidecar names only Targum addresses that exist in the catalogue", () => {
  const ids = Object.keys(file.resources);
  assert.equal(ids.length, 41);
  for (const id of ids) {
    const r = cat.resources.find((x) => x.id === id);
    assert.ok(r, id);
    assert.equal(r.url, file.resources[id]);
    assert.match(r.url, /Targum|Onkelos|Minei_Targuma/);
  }
});

test("he becomes arc only for listed resources at the exact address; other languages are kept", () => {
  const p = { resources: [
    { id: "R1247", url: file.resources.R1247, languages: ["he", "en"] },
    { id: "R1253", url: file.resources.R1253, language: "he" },
    { id: "R1247x", url: "https://example.org/", languages: ["he", "en"] },
    { id: "R0001", url: "https://www.sefaria.org/Genesis.1.1", language: "he" },
    { id: "R1259", url: "https://elsewhere.example/", language: "he" },
  ] };
  const out = applyAramaic(p, file).resources;
  assert.deepEqual(out[0].languages, ["arc", "en"]);
  assert.equal(out[1].language, "arc");
  assert.deepEqual(out[2].languages, ["he", "en"]);
  assert.equal(out[3].language, "he");
  assert.equal(out[4].language, "he");
});

test("a malformed sidecar changes nothing", () => {
  const p = { resources: [{ id: "R1253", url: file.resources.R1253, language: "he" }] };
  assert.equal(applyAramaic(p, null), p);
  assert.equal(applyAramaic(p, { schema: "x" }), p);
});
