import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the signed-out Browse preview keeps only complete profiles", () => {
  const counts = readFileSync(new URL("../src/lib/public-counts.ts", import.meta.url), "utf8");
  assert.match(counts, /wanted: 8 \}\)\)\s*\.filter\(isCompleteCard\)\s*\.slice\(0, 4\)/);
  const rule = readFileSync(new URL("../src/lib/preview-cards.ts", import.meta.url), "utf8");
  for (const field of ["topics", "time_of_day", "frequency", "languages", "study_languages", "preference"]) {
    assert.ok(rule.includes(`card.${field}`), field);
  }
});
