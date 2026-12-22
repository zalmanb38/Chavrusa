// The weekly Torah reading (the Shabbos parsha) and the Yom Tov days, for Israel and the diaspora.
//
// Method. The cycle of a Hebrew year Y begins on the first Shabbos after Simchas Torah (Bereshis) and runs to the
// Shabbos before Sukkos of year Y+1 (Ha'azinu); a Shabbos that is itself Yom Tov or Chol Hamoed has the festival
// reading instead and takes no parsha. The 53 parshiyot from Bereshis to Ha'azinu are laid onto the remaining
// Shabbosos, and some pairs are read together so that the cycle fits (Maimonides, Hilchos Tefillah 13:2, names the
// anchors and says that pairs are joined so that the Torah is finished within the year and these readings fall in their season).
//
// Which pairs are joined is worked out here from those published anchors, not copied from a table:
//   - Bamidbar is read before Shavuos;
//   - Va'etchanan is the first Shabbos after Tisha B'Av (Devarim is Shabbos Chazon);
//   - Nitzavim is the Shabbos before Rosh Hashana;
//   - in a plain (12-month) year Tzav is the Shabbos before Pesach (Hilchos Tefillah 13:2, Tzav before Pesach in a plain year);
//   - in a leap year (the extra month of Adar) Vayakhel and Pekudei are not joined.
// Of the seven pairs that may be joined (Vayakhel-Pekudei, Tazria-Metzora, Acharei Mos-Kedoshim, Behar-Bechukosai,
// Chukas-Balak, Matos-Masei, Nitzavim-Vayeilech), the set that makes the count fit and keeps every anchor is chosen;
// where more than one set does, the pairs are preferred in a customary order: Matos-Masei first, then in a plain year
// Vayakhel-Pekudei, Tazria-Metzora, Acharei Mos-Kedoshim, Behar-Bechukosai and last Chukas-Balak; in a leap year Chukas-Balak
// comes right after Matos-Masei. Only that last preference (which of several fitting sets) was settled by comparing with
// the readings of the calendar as Hebcal printed them; scripts/test-own-provider.mjs proves the result equals those readings
// for every year from 5744 to 5961 in Israel and the diaspora (frozen hashes), and a year that cannot satisfy the anchors throws.

import { AV, NISAN, SIVAN, TISHREI, epochDayOfHebrew, hebrewDateOfEpochDay, isLeapYear, roshHashanaEpochDay, weekdayOfEpochDay } from "./hebrew-calendar";

export type FestivalKind = "pesach" | "shavuot" | "other";

export interface ShabbosReading {
  /** Set when the Shabbos is itself a festival (no parsha). */
  festival: FestivalKind | null;
  /** Indices into PARSHIYOT; two entries for a combined parsha. Empty on a festival. */
  parshiyot: number[];
}

// The pairs that may be joined, by index of the first parsha: 21 Vayakhel-Pekudei, 26 Tazria-Metzora,
// 28 Achrei Mos-Kedoshim, 31 Behar-Bechukosai, 38 Chukas-Balak, 41 Matos-Masei, 50 Nitzavim-Vayeilech, in order of preference.
const JOINABLE = [41, 21, 26, 28, 31, 38, 50];
// In a leap year the weeks after Shavuos are joined before those after Pesach: Chukas-Balak comes before Tazria-Metzora.
const PREFERENCE_PLAIN = [41, 21, 26, 28, 31, 38, 50];
const PREFERENCE_LEAP = [41, 38, 26, 28, 31, 21, 50];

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
  const shavuos = epochDayOfHebrew(year, SIVAN, 6);
  const pesach = epochDayOfHebrew(year, NISAN, 15);
  const tishaBeAv = epochDayOfHebrew(year, AV, 9);
  const roshHashanaNext = roshHashanaEpochDay(year + 1);
  const lastBefore = (limitDay: number) => { let r = -1; for (const d of free) if (d < limitDay) r = d; return r; };
  const plain = !isLeapYear(year);
  let units: number[][] = [];
  let best: number[] | null = null;
  for (let mask = 0; mask < 1 << JOINABLE.length; mask++) {
    const joined = JOINABLE.filter((_, i) => (mask >> i) & 1);
    const candidate: number[][] = [];
    for (let p = 0; p <= 52; p++) {
      if (joined.includes(p)) { candidate.push([p, p + 1]); p++; } else candidate.push([p]);
    }
    if (candidate.length !== free.length) continue;
    const dayOf = (parsha: number) => free[candidate.findIndex((u) => u.includes(parsha))];
    if (!(dayOf(33) < shavuos)) continue;
    if (dayOf(44) !== free.find((d) => d > tishaBeAv)) continue;
    if (dayOf(50) !== lastBefore(roshHashanaNext)) continue;
    if (plain && dayOf(24) !== lastBefore(pesach)) continue;
    if (!plain && joined.includes(21)) continue; // a leap year has the extra weeks of Adar I: Vayakhel and Pekudei stay separate
    // Prefer the set that uses the earliest pairs in the customary order.
    const rank = (plain ? PREFERENCE_PLAIN : PREFERENCE_LEAP).map((p) => (joined.includes(p) ? 0 : 1));
    const earlier = !best || (() => { for (let i = 0; i < rank.length; i++) if (rank[i] !== best![i]) return rank[i] < best![i]; return false; })();
    if (earlier) { best = rank; units = candidate; }
  }
  if (!best) throw new Error(`Torah reading layout for ${year} (${il ? "Israel" : "diaspora"}): no way to join pairs so that ${free.length} Shabbosos hold the cycle with the anchors kept`);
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
