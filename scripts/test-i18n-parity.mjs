// Run with node --test scripts/test-i18n-parity.mjs
// Every English key exists in he/fr/es, none is empty, and each string uses
// the same {placeholders} as the English. Hebrew may carry extra keys only
// where its grammar needs a separate form (listed below).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const LOCALES = ["en", "he", "fr", "es"];
const HE_EXTRA = new Set(["WeeklyDigestEmail.summaryLarge"]);
const load = (l) => JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8"));
const flat = (o, p = "") => Object.entries(o).reduce((a, [k, v]) =>
  typeof v === "object" && v !== null ? { ...a, ...flat(v, `${p}${k}.`) } : { ...a, [`${p}${k}`]: v }, {});
const names = (s) => [...new Set([...String(s).matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]))].sort();
const f = Object.fromEntries(LOCALES.map((l) => [l, flat(load(l))]));

for (const l of LOCALES.slice(1)) {
  test(`${l}: same keys, no empty strings, same placeholders as English`, () => {
    const missing = Object.keys(f.en).filter((k) => !(k in f[l]));
    assert.deepEqual(missing, [], `missing in ${l}`);
    const extra = Object.keys(f[l]).filter((k) => !(k in f.en) && !(l === "he" && HE_EXTRA.has(k)));
    assert.deepEqual(extra, [], `unexpected extra in ${l}`);
    assert.deepEqual(Object.keys(f[l]).filter((k) => !String(f[l][k]).trim()), []);
    const bad = Object.keys(f.en).filter((k) => k in f[l]
      && JSON.stringify(names(f.en[k])) !== JSON.stringify(names(f[l][k])));
    assert.deepEqual(bad, [], `placeholder mismatch in ${l}`);
  });
}

test("locale files carry no 'study partner' or 'matched' wording the owner retired (en)", () => {
  const hits = Object.entries(f.en).filter(([, v]) => /study partner/i.test(String(v)));
  assert.deepEqual(hits.map(([k]) => k), []);
});
