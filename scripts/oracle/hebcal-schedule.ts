// TEST ORACLE ONLY (never imported by the app): the original Hebcal-based engine, kept to prove the own provider equals it.
// Today's Learning: the day's assignment in each program a member can follow.
//
// SERVER ONLY. This module pulls in Hebcal (@hebcal/core is GPL-2.0-or-later), so it must be imported by server code
// and never by a client component: the licence is not triggered by serving pages, but would be by shipping the code
// to browsers. Everything it returns is plain, JSON-serialisable data with no wording in it; the page picks the
// words (and the four languages) from messages/*.json.
//
// Day rule. Every program is keyed to the member's LOCAL CIVIL DATE, not to nightfall: Chabad.org's own Daily Study
// page does the same (a page loaded after nightfall still shows the civil date's Hebrew day), and Daf Yomi, Mishnah
// Yomi and the Rambam cycles are civil-day cycles anyway. The Hebrew date is derived from that civil date.
//
// What Hebcal supplies and what it does not (see docs/todays-learning.md for the evidence):
//   - Daf Yomi, Mishnah Yomi, Tanya Yomi, Rambam 1 and 3 chapters, Sefer Hamitzvos day, monthly Tehillim: Hebcal, each
//     checked against Chabad.org on 13 dates (scripts/test-today-learning.mjs).
//   - Weekly Tehillim: the standard seven-day division, fixed table here.
//   - Chitas Chumash: the week's parsha (Hebcal Sedra, Israel or diaspora) and the weekday's portion number
//     (Sunday 1st ... Shabbos 7th). Verse ranges are deliberately NOT given: Chabad.org's division differs from the
//     standard aliyah in at least one place (Vayigash 5th starts at 46:8, Hebcal's fifth aliyah at 45:28), so the
//     page links to Chabad.org for the verses instead of showing a range that could be wrong.
//   - Hayom Yom: the Hebrew month and day only; Chabad.org's page chooses the entry.

import { HDate, HebrewCalendar, Locale, Sedra, flags, greg } from "@hebcal/core";
import { DafYomi, DafYomiEvent, MishnaYomiEvent, MishnaYomiIndex, dailyPsalms, dailyRambam1, dailyRambam3, seferHaMitzvot, tanyaYomi } from "@hebcal/learning";

import type { CivilDate, LearningLocation, Named, SeferItem, TodaySchedule } from "../../src/lib/today-learning/schedule";

const TEHILLIM_WEEKLY: readonly (readonly [number, number])[] = [
  [1, 29], // Sunday
  [30, 50], // Monday
  [51, 72], // Tuesday
  [73, 89], // Wednesday
  [90, 106], // Thursday
  [107, 119], // Friday
  [120, 150], // Shabbos
];

const TANYA_PARTS: Record<string, 1 | 2 | 3 | 4 | 5> = {
  "Likkutei Amarim": 1,
  "Shaar HaYichud VehaEmunah": 2,
  "Iggeret HaTeshuvah": 3,
  "Iggeret HaKodesh": 4,
  "Kuntres Acharon": 5,
};

function groupChapters(readings: { name: string; perek: number | string }[]): { book: Named; chapter: string }[] {
  const out: { name: string; chapters: string[] }[] = [];
  for (const r of readings) {
    const last = out[out.length - 1];
    if (last && last.name === r.name) last.chapters.push(String(r.perek));
    else out.push({ name: r.name, chapters: [String(r.perek)] });
  }
  return out.map((g) => ({
    book: named(g.name),
    // Consecutive chapters read "16-18"; the restart days give ranges of their own ("1-21", "22-33", "34-45"), kept as given.
    chapter: g.chapters.length === 1 ? g.chapters[0] : g.chapters.every((c) => /^\d+$/.test(c)) ? `${g.chapters[0]}-${g.chapters[g.chapters.length - 1]}` : g.chapters.join(", "),
  }));
}

function psalmRange([a, b]: [number | string, number | string]): TodaySchedule["tehillimMonthly"] {
  const split = (x: number | string): [number, number | undefined] => {
    const [p, v] = String(x).split(":");
    return [Number(p), v === undefined ? undefined : Number(v)];
  };
  const [from, fromVerse] = split(a);
  const [to, toVerse] = split(b);
  return { from, to, ...(fromVerse !== undefined ? { fromVerse } : {}), ...(toVerse !== undefined ? { toVerse } : {}) };
}

function named(name: string): Named {
  return { latin: Locale.gettext(name, "ashkenazi"), hebrew: Locale.gettext(name, "he-x-NoNikud") };
}

/** The Hebcal date for a civil date: noon local time, so a daylight-saving gap at midnight can never move the day. */
export function hdateOf(c: CivilDate): HDate {
  return new HDate(greg.greg2abs(new Date(c.y, c.m - 1, c.d, 12)));
}

const mishnaIndex = new MishnaYomiIndex();
const sedraCache = new Map<string, Sedra>();
function sedraFor(year: number, il: boolean): Sedra {
  const key = `${year}:${il}`;
  let s = sedraCache.get(key);
  if (!s) { s = new Sedra(year, il); sedraCache.set(key, s); }
  return s;
}

/**
 * The parsha a Chitas week studies: that of the coming Shabbos (the date itself when it is Shabbos). When that Shabbos
 * is Yom Tov or Chol Hamoed there is no parsha to read, and Chabad.org keeps studying the next regular one: on
 * Erev Pesach 5787 it shows Acharei, on Shavuos II (a diaspora Shabbos) it shows Naso, the same as the Shabbos after.
 */
export function chitasParsha(h: HDate, il: boolean): { parsha: string[]; skipped: string[] } {
  let sat = h.onOrAfter(6);
  const skipped: string[] = [];
  for (let i = 0; i < 6; i++) {
    const r = sedraFor(sat.getFullYear(), il).lookup(sat);
    if (!r.chag) return { parsha: r.parsha, skipped };
    skipped.push(...r.parsha);
    sat = sat.add(7);
  }
  throw new Error("no regular parsha within six weeks");
}

/** Rosh Hashana, Yom Kippur, Sukkos, Shemini Atzeres/Simchas Torah, Pesach, Shavuos (the days that are Yom Tov where the member is). */
function isYomTovDay(h: HDate, il: boolean): boolean {
  return HebrewCalendar.getHolidaysOnDate(h, il)?.some((ev) => (ev.getFlags() & flags.CHAG) !== 0) ?? false;
}

export function scheduleFor(civil: CivilDate, location: LearningLocation): TodaySchedule {
  const il = location === "israel";
  const date = new Date(civil.y, civil.m - 1, civil.d, 12);
  const h = hdateOf(civil);
  const weekday = h.getDay();

  const monthName = h.getMonthName();
  const month = named(monthName);
  const { parsha, skipped } = chitasParsha(h, il);
  const festivalWeek = skipped.length > 0;
  const basis = parsha.length > 1 ? "unverified" : !festivalWeek ? "regular" : skipped.every((n) => /^(Pesach|Shavuot)/.test(n)) ? "festival" : "unverified";

  const tanya = tanyaYomi(date);
  const part = TANYA_PARTS[tanya.book];
  if (!part) throw new Error(`unknown Tanya book: ${tanya.book}`);

  const sh = seferHaMitzvot(date);
  const items: SeferItem[] = sh.reading.split(", ").map((token) => {
    const m = /^([PN])(\d+)$/.exec(token);
    return m ? { kind: m[1] === "P" ? "positive" : "negative", n: Number(m[2]) } : { kind: "text", text: token };
  });

  const daf = new DafYomi(date);
  const r1 = dailyRambam1(date);
  const rb1 = { book: named(r1.name), chapter: String(r1.perek) };
  const mishnayos = mishnaIndex.lookup(date);

  return {
    civil,
    weekday,
    location,
    hebrewDate: {
      day: h.getDate(),
      month,
      year: h.getFullYear(),
      leapYear: HDate.isLeapYear(h.getFullYear()),
      text: { latin: h.render("ashkenazi"), hebrew: h.renderGematriya(true) },
    },
    chumash: {
      parsha: { latin: parsha.map((p) => Locale.gettext(p, "ashkenazi")).join("-"), hebrew: parsha.map((p) => Locale.gettext(p, "he-x-NoNikud")).join("-") },
      portion: weekday + 1,
      combined: parsha.length > 1,
      basis,
      yomTovToday: isYomTovDay(h, il),
    },
    tehillimMonthly: psalmRange(dailyPsalms(date)),
    tehillimWeekly: { from: TEHILLIM_WEEKLY[weekday][0], to: TEHILLIM_WEEKLY[weekday][1] },
    tanya: { book: named(tanya.book), chapter: tanya.chap ?? null, part, frontMatter: tanya.section ?? null },
    rambam1: rb1,
    rambam3: groupChapters(dailyRambam3(date)),
    seferHamitzvos: { day: sh.day, items, note: sh.note ?? null },
    hayomYom: { day: h.getDate(), month },
    dafYomi: { tractate: named(daf.getName()), daf: Number(daf.getBlatt()), url: new DafYomiEvent(h).url() },
    mishnahYomiUrl: new MishnaYomiEvent(h, mishnayos).url(),
    mishnahYomi: mishnayos.map((m) => {
      const [chapter, mishnah] = m.v.split(":").map(Number);
      return { tractate: named(m.k), chapter, mishnah };
    }),
  };
}

