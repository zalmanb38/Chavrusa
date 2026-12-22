// LocalDateTime must format in all four weekday/withTime combinations, in every locale, on the server path
// (UTC + zone label) and in the browser. dateStyle with timeZoneName throws in JavaScript: guard against its return.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("../src/components/LocalDateTime.tsx", import.meta.url), "utf8");

test("no dateStyle/timeStyle in LocalDateTime (they cannot be combined with timeZoneName)", () => {
  assert.doesNotMatch(source, /dateStyle|timeStyle/);
});

test("all combinations format without throwing, in four locales", () => {
  for (const locale of ["en", "he", "fr", "es"]) for (const weekday of [false, true]) for (const withTime of [false, true]) for (const inBrowser of [false, true]) {
    const base = { ...(weekday ? { weekday: "short" } : {}), year: "numeric", month: "short", day: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}) };
    const options = inBrowser ? base : { ...base, timeZone: "UTC", ...(withTime ? { timeZoneName: "short" } : {}) };
    const text = new Intl.DateTimeFormat(locale, options).format(new Date("2026-12-23T01:00:00Z"));
    assert.ok(text.length > 4, `${locale} ${weekday} ${withTime} ${inBrowser}`);
    if (!inBrowser && withTime) assert.match(text, /UTC|GMT/);
  }
});

test("the component builds its options the same way (spot check of the source)", () => {
  assert.match(source, /timeZoneName: "short"/);
  assert.match(source, /hour: "numeric", minute: "2-digit"/);
});
