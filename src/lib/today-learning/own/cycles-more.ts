// More daily programs for the wider community: Daf-a-Week, Yerushalmi Yomi (Vilna), Arukh HaShulchan Yomi and 929.
//
// Adapted from @hebcal/learning 6.13.2 (BSD-2-Clause; copyright (c) 2026, hebcal) in the same way as ./cycles.ts, on this
// project's own date arithmetic. The data tables are in ./more-data.ts, which carries the licence text. Each program was
// also checked against Sefaria's own calendar service (an independent implementation) on forty dates; see
// scripts/fixtures/more-programs-sefaria-check.json and scripts/test-more-programs.mjs.

import { AHSY_TABLE, TANAKH_CHAPTERS, YERUSHALMI_MAP, YERUSHALMI_VILNA } from "./more-data";
import { BAVLI } from "./learning-data";
import { AV, TISHREI, epochDayOfCivil, epochDayOfHebrew, hebrewDateOfEpochDay, weekdayOfEpochDay } from "./hebrew-calendar";
import { dafUrl, type DafReading } from "./cycles";

const day = (y: number, m: number, d: number) => epochDayOfCivil(y, m, d);

// ---- Daf-a-Week ----
// One daf of the Bavli a week, Sunday to Shabbos. The cycle began on Sunday 6 March 2005 and follows the 2,711-daf Daf Yomi.
const WEEKLY_START = day(2005, 3, 6);
const WEEKLY_DAYS = 2711 * 7;
const WEEKLY_OFFSETS: Record<number, number> = { 36: 21, 37: 24, 38: 32 }; // Kinnim, Tamid, Midos continue Meilah's numbering
export function dafWeekly(epoch: number): DafReading | null {
  if (epoch < WEEKLY_START) return null;
  const week = Math.trunc(((epoch - WEEKLY_START) % WEEKLY_DAYS) / 7);
  let sofar = 0;
  for (let i = 0; i < BAVLI.length; i++) {
    const last = BAVLI[i][1];
    sofar += last - 1;
    if (week < sofar) return { name: BAVLI[i][0], blatt: last + 1 - (sofar - week) + (WEEKLY_OFFSETS[i] ?? 0), cycle: 0 };
  }
  throw new Error("Daf-a-Week table is inconsistent");
}
export { dafUrl as dafWeeklyUrl };

// ---- Yerushalmi Yomi (Vilna edition) ----
// One daf a day, no reading on Yom Kippur or Tish'a B'Av (the fast on the 10th of Av when the 9th is Shabbos). The cycle
// began on 2 February 1980 and takes about 4 1/4 years.
const YERUSHALMI_START = day(1980, 2, 2);
const YERUSHALMI_DAPIM = YERUSHALMI_VILNA.reduce((n, [, c]) => n + c, 0);
function yomKippur(year: number): number { return epochDayOfHebrew(year, TISHREI, 10); }
function tishaBav(year: number): number {
  const nine = epochDayOfHebrew(year, AV, 9);
  return weekdayOfEpochDay(nine) === 6 ? nine + 1 : nine;
}
/** Days of fasting-without-reading before `epoch`, counted from an origin that cancels when two counts are subtracted. */
function skippedBefore(epoch: number): number {
  const year = hebrewDateOfEpochDay(epoch).year;
  return 2 * year + (yomKippur(year) < epoch ? 1 : 0) + (tishaBav(year) < epoch ? 1 : 0);
}
export interface YerushalmiReading { name: string; blatt: number }
/**
 * Horayot and Niddah, the last 32 days of a cycle, are left out: Sefaria's calendar (the independent check) returns no
 * Yerushalmi reading on those days (2018-07-15 to 20, Horayot), so they could not be verified.
 */
const UNVERIFIED_TRACTATES = new Set(["Horayot", "Niddah"]);
export function yerushalmiYomi(epoch: number): YerushalmiReading | null {
  const r = yerushalmiRaw(epoch);
  return r && !UNVERIFIED_TRACTATES.has(r.name) ? r : null;
}
function yerushalmiRaw(epoch: number): YerushalmiReading | null {
  if (epoch < YERUSHALMI_START) return null;
  const year = hebrewDateOfEpochDay(epoch).year;
  if (epoch === yomKippur(year) || epoch === tishaBav(year)) return null;
  let total = (epoch - YERUSHALMI_START - (skippedBefore(epoch) - skippedBefore(YERUSHALMI_START))) % YERUSHALMI_DAPIM;
  for (const [name, dapim] of YERUSHALMI_VILNA) {
    if (total < dapim) return { name, blatt: total + 1 };
    total -= dapim;
  }
  throw new Error("Yerushalmi table is inconsistent");
}
export function yerushalmiUrl(r: YerushalmiReading): string {
  const book = `https://www.sefaria.org/Jerusalem_Talmud_${r.name.replaceAll(" ", "_")}`;
  const ref = YERUSHALMI_MAP[r.name]?.[r.blatt - 1];
  return ref ? `${book}.${ref.replaceAll(":", ".")}?lang=bi` : `${book}?lang=bi`;
}

// ---- Arukh HaShulchan Yomi ----
// The whole Arukh HaShulchan in 1,719 days, every day of the week; the current cycle began on 29 May 2020.
const AHSY_START = day(2020, 5, 29);
const AHSY_SECTIONS = ["", "Orach Chaim", "Yoreh De'ah", "Even HaEzer", "Choshen Mishpat"];
export interface AhsyReading { section: string; ref: string }
export function arukhHaShulchanYomi(epoch: number): AhsyReading | null {
  if (epoch < AHSY_START) return null;
  const [s, v] = AHSY_TABLE[(epoch - AHSY_START) % AHSY_TABLE.length];
  return { section: AHSY_SECTIONS[s], ref: v.replaceAll(".", ":") };
}
export function ahsyUrl(r: AhsyReading): string {
  return `https://www.sefaria.org/Arukh_HaShulchan%2C_${r.section.replaceAll(" ", "_")}.${r.ref.replaceAll(":", ".")}?lang=bi`;
}

// ---- 929 ----
// One chapter of Tanakh a day, Sunday to Thursday (no reading Friday or Shabbos), 929 chapters in 1,299 days. The second
// cycle began on Sunday 15 July 2018 and each later one starts on the Sunday after the 929th chapter. The first cycle
// had holiday pauses of its own and is not reproduced, so earlier dates have no reading here. Sefaria's calendar (the
// independent check) publishes readings through the end of the fourth cycle (April 2029) and none for the fifth, so
// nothing is shown after that until it can be checked.
const NINE29_START = day(2018, 7, 15);
const NINE29_CYCLE = 1302;
const NINE29_LAST = 1298;
const NINE29_CYCLES_VERIFIED = 3; // cycles 2, 3 and 4 counted from NINE29_START
export interface Nine29Reading { book: string; chapter: number; cycleChapter: number }
export function nine29(epoch: number): Nine29Reading | null {
  if (epoch < NINE29_START) return null;
  if (Math.floor((epoch - NINE29_START) / NINE29_CYCLE) >= NINE29_CYCLES_VERIFIED) return null;
  const into = (epoch - NINE29_START) % NINE29_CYCLE;
  const dow = weekdayOfEpochDay(epoch);
  if (dow === 5 || dow === 6 || into > NINE29_LAST) return null;
  const cycleChapter = Math.floor(into / 7) * 5 + Math.min(into % 7, 5) + 1;
  let left = cycleChapter;
  for (const [book, chapters] of TANAKH_CHAPTERS) {
    if (left <= chapters) return { book, chapter: left, cycleChapter };
    left -= chapters;
  }
  throw new Error("929 table is inconsistent");
}
export function nine29Url(r: Nine29Reading): string {
  return `https://www.sefaria.org/${r.book.replaceAll(" ", "_")}.${r.chapter}?lang=bi`;
}
