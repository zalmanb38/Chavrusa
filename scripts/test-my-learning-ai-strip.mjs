// The AI Chavrusa strip on My Learning exists only when the feature is offered to this member, like the menu link.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../src/app/[locale]/(member)/learning/page.tsx", import.meta.url), "utf8");

test("the AI strip is gated by aiChavrusaOffered(member) and renders nothing otherwise", () => {
  assert.match(page, /const ai = aiChavrusaOffered\(user\.id\);/);
  const gate = page.indexOf("{ai ? (");
  const strip = page.indexOf('aria-labelledby="ai-h"');
  assert.ok(gate > 0 && strip > gate, "the strip sits inside the `ai ?` branch");
  assert.match(page.slice(strip, strip + 1500), /\) : null\}/);
  assert.equal((page.match(/tz\("aiTitle"\)/g) ?? []).length, 1, "the AI wording appears only inside the gated strip");
});

test("every language has the strip wording", () => {
  for (const l of ["en", "he", "fr", "es"]) {
    const t = JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8")).TodayLearning;
    for (const k of ["aiTitle", "aiSub", "aiGo", "privateShort", "customize", "backToToday", "rambam1Short", "rambam3Short"]) assert.ok(t[k], `${l}.TodayLearning.${k}`);
  }
});
