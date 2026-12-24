// One duplicate rule: the validator's canonicalUrl decides the pinned cases, and the batch tool uses that same function.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const { canonicalUrl } = loadLib("validate");
const cases = JSON.parse(readFileSync(new URL("./fixtures/library-duplicate-cases.json", import.meta.url), "utf8"));
const tool = fileURLToPath(new URL("./apply-library-batch.mjs", import.meta.url));

test("pinned cases: every 'same' pair is one address, every 'different' pair stays apart", () => {
  for (const [a, b] of cases.same) assert.equal(canonicalUrl(a), canonicalUrl(b), `${a} vs ${b}`);
  for (const [a, b] of cases.different) assert.notEqual(canonicalUrl(a), canonicalUrl(b), `${a} vs ${b}`);
});

function run(catUrls, fragUrls) {
  const dir = mkdtempSync(join(tmpdir(), "dup-"));
  const res = (id, url) => ({ id, url, title: id, provider: "T", format: "audio", language: null, associations: [{ workId: "W1", relationship: "related_series" }], order: 1 });
  writeFileSync(join(dir, "c.json"), JSON.stringify({ works: [{ id: "W1" }], resources: catUrls.map((u, i) => res(`R${i + 1}`, u)) }));
  writeFileSync(join(dir, "f.json"), JSON.stringify({ works: [], resources: fragUrls.map((u, i) => res(`R${i + 100}`, u)) }));
  return spawnSync(process.execPath, [tool, join(dir, "c.json"), join(dir, "f.json")], { encoding: "utf8" });
}

test("the batch tool refuses exactly the pairs the validator calls the same, and accepts the different ones", () => {
  for (const [a, b] of cases.same) assert.equal(run([a], [b]).status, 1, `tool accepted ${b} after ${a}`);
  for (const [a, b] of cases.different) assert.equal(run([a], [b]).status, 0, `tool refused ${b} after ${a}`);
});

test("the batch tool refuses a repeat inside one batch", () => {
  assert.equal(run([], ["https://www.chabad.org/library/article_cdo/aid/1/jewish/A.htm", "https://chabad.org/library/article_cdo/aid/1"]).status, 1);
});
