// The weekly Torah reading (the Shabbos parsha) and the Yom Tov days, for Israel and the diaspora.
//
// Method. The cycle of a Hebrew year Y begins on the first Shabbos after Simchas Torah (Bereshis) and runs to the
// Shabbos before Sukkos of year Y+1 (Ha'azinu); a Shabbos that is itself Yom Tov or Chol Hamoed has the festival
// reading instead and takes no parsha. The 53 parshiyot from Bereshis to Ha'azinu are laid onto the remaining
// Shabbosos, and some pairs are read together so that the cycle fits. Which pairs are joined depends only on the weekday
// of Rosh Hashana, the length of the year and the place (the 14 year types of Maimonides, Hilchos Tefillah 13), listed
// in JOINS below. scripts/test-own-provider.mjs lays out every year from 5744 to 5961 and requires the number of
// parshiyot to equal the number of free Shabbosos, so a wrong table entry cannot go unnoticed.

import { NISAN, SIVAN, TISHREI, daysInYear, epochDayOfHebrew, hebrewDateOfEpochDay, roshHashanaEpochDay, weekdayOfEpochDay } from "./hebrew-calendar";

export type FestivalKind = "pesach" | "shavuot" | "other";

export interface ShabbosReading {
  /** Set when the Shabbos is itself a festival (no parsha). */
  festival: FestivalKind | null;
  /** Indices into PARSHIYOT; two entries for a combined parsha. Empty on a festival. */
  parshiyot: number[];
}

// Joined pairs (the index of the first parsha of the pair), by "weekday of Rosh Hashana-days in the year", per place.
// 21 Vayakhel-Pekudei, 26 Tazria-Metzora, 28 Achrei Mos-Kedoshim, 31 Behar-Bechukosai, 38 Chukas-Balak,
// 41 Matos-Masei, 50 Nitzavim-Vayeilech. Weekdays: 1 Monday, 2 Tuesday, 4 Thursday, 6 Shabbos.
const JOINS_DIASPORA: Record<string, number[]> = {
  "1-353": [21, 26, 28, 31, 41, 50], "1-355": [21, 26, 28, 31, 38, 41, 50], "1-383": [38, 41, 50], "1-385": [41],
  "2-354": [21, 26, 28, 31, 38, 41, 50], "2-384": [41],
  "4-354": [21, 26, 28, 31, 41], "4-355": [26, 28, 31, 41], "4-383": [], "4-385": [50],
  "6-353": [21, 26, 28, 31, 41], "6-355": [21, 26, 28, 31, 41, 50], "6-383": [41, 50], "6-385": [38, 41, 50],
};
const JOINS_ISRAEL: Record<string, number[]> = {
  "1-353": [21, 26, 28, 31, 41, 50], "1-355": [21, 26, 28, 31, 41, 50], "1-383": [41, 50], "1-385": [],
  "2-354": [21, 26, 28, 31, 41, 50], "2-384": [],
  "4-354": [21, 26, 28, 41], "4-355": [26, 28, 31, 41], "4-383": [], "4-385": [50],
  "6-353": [21, 26, 28, 31, 41], "6-355": [21, 26, 28, 31, 41, 50], "6-383": [41, 50], "6-385": [41, 50],
};

function joinsOf(year: number, il: boolean): number[] {
  const key = `${weekdayOfEpochDay(roshHashanaEpochDay(year))}-${daysInYear(year)}`;
  const joins = (il ? JOINS_ISRAEL : JOINS_DIASPORA)[key];
  if (!joins) throw new Error(`no year type for ${key}`);
  return joins;
}

/** What festival (if any) a Shabbos is, in Israel or the diaspora. */
function festivalOn(epochDay: number, il: boolean): FestivalKind | null {
  const h = hebrewDateOfEpochDay(epochDay);
  if (h.month === NISAN && h.day >= 15 && h.day <= (il ? 21 : 22)) return "pesach";
  if (h.month === SIVAN && (h.day === 6 || (!il && h.day === 7))) return "shavuot";
  if (h.month === TISHREI && (h.day <= 2 || h.day === 10 || (h.day >= 15 && h.day <= (il ? 22 : 23)))) return "other"; // Rosh Hashana, Yom Kippur, Sukkos to Simchas Torah
  return null;
}

const layouts = new Map<string, Map<number, number[]>>();

/** Shabbosos of the cycle that starts after Sukkos of `year`, each with its parsha indices. */
function layoutFor(year: number, il: boolean): Map<number, number[]> {
  const key = `${year}:${il}`;
  const cached = layouts.get(key);
  if (cached) return cached;
  // Bereshis: the first Shabbos after Simchas Torah (22 Tishrei in Israel, 23 in the diaspora).
  let s = epochDayOfHebrew(year, TISHREI, il ? 22 : 23) + 1;
  while (weekdayOfEpochDay(s) !== 6) s++;
  const limit = epochDayOfHebrew(year + 1, TISHREI, 15);
  const free: number[] = [];
  for (; s < limit; s += 7) if (!festivalOn(s, il)) free.push(s);
  const joins = new Set(joinsOf(year, il));
  const units: number[][] = [];
  for (let p = 0; p <= 52; p++) {
    if (joins.has(p)) { units.push([p, p + 1]); p++; } else units.push([p]);
  }
  if (units.length !== free.length) throw new Error(`Torah reading layout for ${year} (${il ? "Israel" : "diaspora"}): ${units.length} readings for ${free.length} Shabbosos`);
  const map = new Map<number, number[]>();
  free.forEach((day, i) => map.set(day, units[i]));
  layouts.set(key, map);
  return map;
}

/** The reading of the Shabbos on this epoch day (it must be a Saturday). */
export function shabbosReading(epochDay: number, il: boolean): ShabbosReading {
  if (weekdayOfEpochDay(epochDay) !== 6) throw new RangeError("not a Shabbos");
  const festival = festivalOn(epochDay, il);
  if (festival) return { festival, parshiyot: [] };
  const h = hebrewDateOfEpochDay(epochDay);
  // Between Rosh Hashana and Sukkos the reading belongs to the previous cycle; after Simchas Torah, to this year's.
  const cycleYear = epochDay < epochDayOfHebrew(h.year, TISHREI, 15) ? h.year - 1 : h.year;
  const parshiyot = layoutFor(cycleYear, il).get(epochDay);
  if (!parshiyot) throw new Error("Shabbos without a reading in the layout");
  return { festival: null, parshiyot };
}

/**
 * Yom Tov days (work forbidden): Rosh Hashana, Yom Kippur, Sukkos, Shemini Atzeres/Simchas Torah, Pesach, Shavuos.
 * Chol Hamoed is not included.
 */
export function isYomTov(epochDay: number, il: boolean): boolean {
  const h = hebrewDateOfEpochDay(epochDay);
  if (h.month === TISHREI) return h.day <= 2 || h.day === 10 || h.day === 15 || (!il && h.day === 16) || h.day === 22 || (!il && h.day === 23);
  if (h.month === NISAN) return h.day === 15 || h.day === 21 || (!il && (h.day === 16 || h.day === 22));
  if (h.month === SIVAN) return h.day === 6 || (!il && h.day === 7);
  return false;
}
