// The study cycles: Tanya Yomi, Sefer Hamitzvos, Rambam (1 and 3 chapters), monthly Tehillim, Daf Yomi, Mishnah Yomi.
//
// Adapted from @hebcal/learning 6.13.2 (BSD-2-Clause; copyright (c) 2026, hebcal): the cycle logic below follows that
// package's modules, rewritten here on this project's own date arithmetic (./hebrew-calendar.ts) so that no GPL code
// is involved. The data tables are in ./learning-data.ts, which carries the full licence text. The Daf Yomi algorithm
// is the public-domain daf.el by Bob Newell. See docs/third-party-licenses-hebcal.md.

import { BAVLI, MISHNAYOT, MISHNEH_TORAH, SEFER_HAMITZVOT, SHEKALIM_MAP, TANYA_YOMI } from "./learning-data";
import { ADAR_I, ADAR_II, CHESHVAN, KISLEV, TISHREI, epochDayOfCivil, isLeapYear, daysInMonth, type HebrewDate } from "./hebrew-calendar";

const day = (y: number, m: number, d: number) => epochDayOfCivil(y, m, d);

/** The cycles that began on 29 April 1984 (27 Nisan 5744): Rambam, Sefer Hamitzvos. */
export const CYCLES_BEGIN = day(1984, 4, 29);

function tooEarly(epoch: number, start: number, name: string): void {
  if (epoch < start) throw new RangeError(`Date too early; ${name} cycle began ${new Date(start * 86400000).toISOString().slice(0, 10)}`);
}

// ---- Tanya Yomi ----
const TANYA_BOOKS: Record<string, string> = { LA: "Likkutei Amarim", SY: "Shaar HaYichud VehaEmunah", IT: "Iggeret HaTeshuvah", IK: "Iggeret HaKodesh", KA: "Kuntres Acharon" };
export interface TanyaReading { book: string; chap?: number; verse: number; section?: string }

// The month keys the Tanya tables use.
function tanyaMonthKey(month: number, leap: boolean): string {
  const keys: Record<number, string> = { 7: "Tishrei", 8: "Cheshvan", 9: "Kislev", 10: "Tevet", 11: "Sh'vat", 1: "Nisan", 2: "Iyyar", 3: "Sivan", 4: "Tamuz", 5: "Av", 6: "Elul" };
  if (month === ADAR_I) return leap ? "Adar I" : "Adar";
  if (month === ADAR_II) return "Adar II";
  return keys[month];
}

export function tanyaYomi(h: HebrewDate): TanyaReading {
  // Each cycle begins on 19 Kislev; the table (leap or regular) is chosen by the year in which the cycle began.
  const beganInYear = h.month === TISHREI || h.month === CHESHVAN || (h.month === KISLEV && h.day < 19) ? h.year - 1 : h.year;
  const table = isLeapYear(beganInYear) ? TANYA_YOMI.leap : TANYA_YOMI.regular;
  const ref = table[tanyaMonthKey(h.month, isLeapYear(h.year))]?.[h.day - 1];
  if (!ref) throw new Error(`No Tanya Yomi reading for ${h.year}-${h.month}-${h.day}`);
  const m = /^([^,]+?)(?:, ([^\d]+?))? (\d+)(?::(\d+))?$/.exec(ref);
  if (!m) throw new Error(`Unparseable Tanya ref: ${ref}`);
  const [, abbr, section, n1, n2] = m;
  const book = TANYA_BOOKS[abbr];
  const reading: TanyaReading = n2 === undefined ? { book, verse: Number(n1) } : { book, chap: Number(n1), verse: Number(n2) };
  if (section) reading.section = section;
  return reading;
}

// ---- Sefer Hamitzvos ----
const SH_NOTES: Record<number, [number, number, number]> = { 140: [148, 149, 161], 161: [149, 148, 140], 258: [296, 295, 259], 259: [295, 296, 258] };
export function seferHaMitzvot(epoch: number): { day: number; reading: string; note?: string } {
  tooEarly(epoch, CYCLES_BEGIN, "Sefer Hamitzvot");
  const day0 = (epoch - CYCLES_BEGIN) % SEFER_HAMITZVOT.length;
  const d = day0 + 1;
  const n = SH_NOTES[d];
  const reading = SEFER_HAMITZVOT[day0];
  if (!n) return { day: d, reading };
  const [nm1, nm2, other] = n;
  return { day: d, reading, note: `In some editions of the Sefer Hamitzvot Schedule, today’s Sefer Hamitzvot (Day ${d}) has Negative Mitzvah ${nm1} listed instead of Negative Mitzvah ${nm2} (and Day ${other} has Negative Mitzvah ${nm2} instead of ${nm1})` };
}

// ---- Rambam ----
export interface RambamReading { name: string; perek: number | string }
const RAMBAM_LEN = 1017;
const FIRST4: string[][] = [
  ["1-21", "22-33", "34-45"],
  ["1-83", "84-166", "167-248"],
  ["1-122", "123-245", "246-365"],
  ["1:1-4:8", "5:1-9:9", "10:1-14:10"],
];
const BOOKS1 = MISHNEH_TORAH.map(([name, ch]) => ({ name, ch }));
const BOOKS3 = BOOKS1.map((b) => ({ ...b }));
BOOKS3[15].ch = 5; // The Order of Prayer has an extra day in the 3-chapter cycle
BOOKS3[20].ch = 8; // the last two chapters of Leavened and Unleavened Bread share a day

function chapterAt(idx: number, books: { name: string; ch: number }[]): RambamReading {
  let total = idx;
  for (let j = 0; j < books.length; j++) {
    if (total < books[j].ch) {
      const n = total + 1;
      return { name: books[j].name, perek: j < 4 ? FIRST4[j][n - 1] : n };
    }
    total -= books[j].ch;
  }
  throw new Error("Rambam index out of range");
}

export function dailyRambam1(epoch: number): RambamReading {
  tooEarly(epoch, CYCLES_BEGIN, "Daily Rambam 1");
  const r = chapterAt((epoch - CYCLES_BEGIN) % RAMBAM_LEN, BOOKS1);
  if (r.name === "The Order of Prayer" && r.perek === 4) r.perek = "4-5";
  return r;
}

export function dailyRambam3(epoch: number): RambamReading[] {
  tooEarly(epoch, CYCLES_BEGIN, "Daily Rambam 3");
  const idx = (((epoch - CYCLES_BEGIN) % (RAMBAM_LEN / 3)) * 3);
  const r1 = chapterAt(idx, BOOKS3);
  if (r1.name === "Leavened and Unleavened Bread" && r1.perek === 8) r1.perek = "8-9";
  return [r1, chapterAt(idx + 1, BOOKS3), chapterAt(idx + 2, BOOKS3)];
}

// ---- Monthly Tehillim ----
const PSALMS: [number | string, number | string][] = [
  [0, 0], [1, 9], [10, 17], [18, 22], [23, 28], [29, 34], [35, 38], [39, 43], [44, 48], [49, 54], [55, 59], [60, 65], [66, 68], [69, 71], [72, 76],
  [77, 78], [79, 82], [83, 87], [88, 89], [90, 96], [97, 103], [104, 105], [106, 107], [108, 112], [113, 118], ["119:1", "119:96"], ["119:97", "119:176"],
  [120, 134], [135, 139], [140, 144], [145, 150],
];
export function dailyPsalms(h: HebrewDate): [number | string, number | string] {
  // In a 29-day month the 29th reads the 29th and 30th days' portions together.
  if (h.day === 29 && daysInMonth(h.month, h.year) === 29) return [140, 150];
  return PSALMS[h.day];
}

// ---- Daf Yomi ----
export interface DafReading { name: string; blatt: number; cycle: number }
const OLD_START = day(1923, 9, 11);
const NEW_START = day(1975, 6, 24);
const OLD_LEN = 2702;
const NEW_LEN = 2711;
const SHEKALIM_INDEX = 4;
const DAF_OFFSETS: Record<number, number> = { 36: 21, 37: 24, 38: 32 }; // Kinnim, Tamid, Midos continue the numbering of Meilah
export function dafYomi(epoch: number): DafReading {
  tooEarly(epoch, OLD_START, "Daf Yomi");
  let cycle: number, dayInCycle: number;
  if (epoch >= NEW_START) {
    cycle = 8 + Math.floor((epoch - NEW_START) / NEW_LEN);
    dayInCycle = (epoch - NEW_START) % NEW_LEN;
  } else {
    cycle = 1 + Math.floor((epoch - OLD_START) / OLD_LEN);
    dayInCycle = (epoch - OLD_START) % OLD_LEN;
  }
  const last = BAVLI.map(([, l]) => l);
  if (cycle < 8) last[SHEKALIM_INDEX] = 13;
  let sofar = 0;
  for (let i = 0; i < last.length; i++) {
    sofar += last[i] - 1;
    if (dayInCycle < sofar) return { name: BAVLI[i][0], blatt: last[i] + 1 - (sofar - dayInCycle) + (DAF_OFFSETS[i] ?? 0), cycle };
  }
  throw new Error("Daf Yomi table is inconsistent");
}

const SEFARIA_NAMES: Record<string, string> = {
  Berachot: "Berakhot", "Rosh Hashana": "Rosh Hashanah", Gitin: "Gittin", "Baba Kamma": "Bava Kamma", "Baba Metzia": "Bava Metzia", "Baba Batra": "Bava Batra",
  Bechorot: "Bekhorot", Arachin: "Arakhin", Midot: "Middot", Shekalim: "Jerusalem_Talmud_Shekalim",
};
function sefariaUrl(book: string, ref: string): string {
  return `https://www.sefaria.org/${book.replaceAll(" ", "_").replaceAll(",", "%2C")}.${ref}?lang=bi`;
}
export function dafUrl(d: DafReading): string {
  if (d.name === "Kinnim" || d.name === "Midot") return `https://www.dafyomi.org/index.php?masechta=meilah&daf=${d.blatt}a`;
  if (d.name === "Shekalim") {
    const a = SHEKALIM_MAP[`${d.blatt}a`];
    const b = SHEKALIM_MAP[`${d.blatt}b`];
    const ref = `${a.split("-")[0]}-${b.includes("-") ? b.split("-")[1] : b}`.replaceAll(":", ".");
    return sefariaUrl("Jerusalem Talmud Shekalim", ref);
  }
  return sefariaUrl(SEFARIA_NAMES[d.name] || d.name, `${d.blatt}a`);
}

// ---- Mishnah Yomi ----
export interface MishnaRef { k: string; v: string }
const MISHNA_START = day(1947, 5, 20);
const MISHNA_DAYS = 4192 / 2;
let mishnaDays: [MishnaRef, MishnaRef][] | null = null;
function buildMishna(): [MishnaRef, MishnaRef][] {
  const all: MishnaRef[] = [];
  for (const [k, chapters] of MISHNAYOT) chapters.forEach((n, c) => { for (let v = 1; v <= n; v++) all.push({ k, v: `${c + 1}:${v}` }); });
  if (all.length !== MISHNA_DAYS * 2) throw new Error("Mishnah table is inconsistent");
  return Array.from({ length: MISHNA_DAYS }, (_, j) => [all[j * 2], all[j * 2 + 1]] as [MishnaRef, MishnaRef]);
}
export function mishnaYomi(epoch: number): [MishnaRef, MishnaRef] {
  tooEarly(epoch, MISHNA_START, "Mishna Yomi");
  mishnaDays ??= buildMishna();
  return mishnaDays[(epoch - MISHNA_START) % MISHNA_DAYS];
}
export function mishnaUrl(m: [MishnaRef, MishnaRef]): string {
  const k1 = m[0].k;
  const prefix = `https://www.sefaria.org/${k1 === "Avot" ? "Pirkei" : "Mishnah"}_${k1.replaceAll(" ", "_")}`;
  if (k1 !== m[1].k) return `${prefix}.${m[0].v.replace(":", ".")}?lang=bi`;
  const p1 = m[0].v.split(":");
  const p2 = m[1].v.split(":");
  return `${prefix}.${p1.join(".")}-${p1[0] === p2[0] ? p2[1] : p2.join(".")}?lang=bi`;
}
