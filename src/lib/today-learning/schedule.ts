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

export type LearningLocation = "diaspora" | "israel";

export interface CivilDate { y: number; m: number; d: number }

export type SeferItem = { kind: "positive" | "negative"; n: number } | { kind: "text"; text: string };

export interface Named { latin: string; hebrew: string }

export interface TodaySchedule {
  civil: CivilDate;
  /** 0 = Sunday ... 6 = Shabbos, of the civil date. */
  weekday: number;
  location: LearningLocation;
  hebrewDate: { day: number; month: Named; year: number; leapYear: boolean; text: Named };
  /** Chitas. */
  chumash: {
    parsha: Named;
    /** 1 (Sunday) to 7 (Shabbos). */
    portion: number;
    /** More than one parsha in the week's reading (e.g. Vayakhel-Pekudei). */
    combined: boolean;
    /**
     * How sure the portion is. "regular": the coming Shabbos is an ordinary single parsha. "festival": the coming Shabbos
     * is Pesach or Shavuos, so the week studies the next regular parsha (observed on Chabad.org for Erev Pesach and
     * Shavuos II 5787). "unverified": a combined parsha, or a Rosh Hashana/Sukkos/Simchas Torah week; no portion is shown.
     */
    basis: "regular" | "festival" | "unverified";
    /** The civil date itself is Yom Tov (or Rosh Hashana, Yom Kippur): the Chitas rule for these days is not verified. */
    yomTovToday: boolean;
  };
  /** Verses are set only where the day starts or ends inside Psalm 119 (days 25 and 26). */
  tehillimMonthly: { from: number; to: number; fromVerse?: number; toVerse?: number };
  tehillimWeekly: { from: number; to: number };
  tanya: { book: Named; chapter: number | null; part: 1 | 2 | 3 | 4 | 5; frontMatter: string | null };
  rambam1: { book: Named; chapter: string };
  /** One entry per book, chapters joined: "16-18". A day can span two books. */
  rambam3: { book: Named; chapter: string }[];
  /** `items` keeps the publisher's own order (introductions, text sections and mitzvos interleaved). */
  seferHamitzvos: { day: number; items: SeferItem[]; note: string | null };
  hayomYom: { day: number; month: Named };
  /** `url` is Hebcal's own link for the daf (Sefaria, or dafyomi.org for the Kodashim tractates it numbers differently). */
  dafYomi: { tractate: Named; daf: number; url: string };
  mishnahYomi: { tractate: Named; chapter: number; mishnah: number }[];
  /** Sefaria link covering both mishnayos. */
  mishnahYomiUrl: string;
}

/**
 * Which programs the panel shows. "gated" programs are still computed (so the tests keep them honest) but hidden until
 * someone has checked them against Chabad.org: flip one entry here, nothing else. See docs/todays-learning.md.
 */
export const PROGRAM_STATUS: Record<"chumash" | "tehillimMonthly" | "tehillimWeekly" | "tanya" | "hayomYom" | "rambam1" | "rambam3" | "seferHamitzvos" | "dafYomi" | "mishnahYomi", "verified" | "gated"> = {
  chumash: "verified",
  tehillimMonthly: "verified",
  tehillimWeekly: "gated", // the standard division, but Chabad.org's page shows only the monthly cycle
  tanya: "verified",
  hayomYom: "gated", // plain-year Adar and 30-day Cheshvan/Kislev entries are unverified
  rambam1: "verified",
  rambam3: "verified",
  seferHamitzvos: "verified",
  dafYomi: "verified",
  mishnahYomi: "verified",
};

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

export function isCivilDate(c: unknown): c is CivilDate {
  const x = c as CivilDate | null;
  if (!x || !Number.isInteger(x.y) || !Number.isInteger(x.m) || !Number.isInteger(x.d)) return false;
  if (x.y < 1984 || x.y > 2200 || x.m < 1 || x.m > 12 || x.d < 1) return false;
  const t = new Date(Date.UTC(x.y, x.m - 1, x.d));
  return t.getUTCFullYear() === x.y && t.getUTCMonth() === x.m - 1 && t.getUTCDate() === x.d;
}

/** The member's local civil date at an instant, in an IANA time zone. An unknown zone falls back to UTC. */
export function civilDateIn(at: Date | number, timeZone: string): CivilDate {
  const when = typeof at === "number" ? new Date(at) : at;
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(when);
  } catch {
    parts = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(when);
  }
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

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
  if (!isCivilDate(civil)) throw new RangeError("not a valid civil date");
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
  const mishnayos = new MishnaYomiIndex().lookup(date);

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

/** Chabad.org's own Daily Study page for a civil date: the address pattern read and verified on 2026-12-17. */
export function chabadDailyStudyUrl(c: CivilDate): string {
  const mm = String(c.m).padStart(2, "0");
  const dd = String(c.d).padStart(2, "0");
  return `https://www.chabad.org/dailystudy/default.asp?tdate=${mm}/${dd}/${c.y}`;
}

/** Chabad.org's dated Hayom Yom page. The pattern was read for one date (22 Dec 2026, from the recovered evidence package); the Hayom Yom row stays gated until the Adar and 30-day-month rules are recorded. */
export function chabadHayomYomUrl(c: CivilDate): string {
  const mm = String(c.m).padStart(2, "0");
  const dd = String(c.d).padStart(2, "0");
  return `https://www.chabad.org/dailystudy/hayomyom.asp?tdate=${mm}/${dd}/${c.y}`;
}
