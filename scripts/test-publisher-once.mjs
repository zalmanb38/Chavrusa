import assert from "node:assert/strict";
import { test } from "node:test";
import { publisherOnce } from "../src/lib/library/publisher-once.ts";

test("the publisher's name is not repeated in a title or edition", () => {
  const cases = [
    ["Likkutei Sichos (Chabad.org)", "Chabad.org", "Likkutei Sichos"],
    ["Lubavitch Library: Derech Mitzvosecha", "Lubavitch Library", "Derech Mitzvosecha"],
    ["Hemshech Vekacha 1: Chabadpedia", "Chabadpedia", "Hemshech Vekacha 1"],
    ["Mishneh Torah: Sefaria collection", "Sefaria", "Mishneh Torah"],
    ["Derech Chaim (HebrewBooks, Kapust)", "HebrewBooks", "Derech Chaim (Kapust)"],
    ["Siddur Im Dach (HebrewBooks, 1913 edition)", "HebrewBooks", "Siddur Im Dach (1913 edition)"],
    ["Chabad.org", "Chabad.org", ""],
    ["Sichos Kodesh Audio (Chabad.org / JEM)", "Chabad.org / JEM", "Sichos Kodesh Audio"],
    ["Kol Avrohom — Shas in Yiddish", "Kol Avrohom", "Shas in Yiddish"],
    ["Tanya: A Tale of Two Souls", "TheYeshiva.net", "Tanya: A Tale of Two Souls"],
  ];
  for (const [text, provider, want] of cases) assert.equal(publisherOnce(text, provider), want, text);
});
