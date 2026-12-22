// Hebrew calendar arithmetic, written for Chavrusa from the fixed rules of the calendar (the mean molad of
// Maimonides' Hilchos Kiddush HaChodesh, the four postponements of Rosh Hashana, the length rules for Cheshvan and
// Kislev). Pure functions, no imports, no third-party code. Validated day by day against `Intl` (calendar "hebrew")
// and against Hebcal in scripts/test-own-provider.mjs.
//
// Days are counted as "epoch days": whole days since 1970-01-01 in UTC, so a Gregorian civil date maps to
// Date.UTC(y, m - 1, d) / 86400000 without any time-zone or daylight-saving effect.

export const TISHREI = 7, CHESHVAN = 8, KISLEV = 9, TEVET = 10, SHVAT = 11, ADAR_I = 12, ADAR_II = 13;
export const NISAN = 1, IYYAR = 2, SIVAN = 3, TAMUZ = 4, AV = 5, ELUL = 6;

export function isLeapYear(year: number): boolean {
  return (7 * year + 1) % 19 < 7;
}

export function epochDayOfCivil(y: number, m: number, d: number): number {
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

// Day count of Rosh Hashana in the fixed-day numbering of the calendar (day 1 = Monday), before the offset to epoch days.
function roshHashanaFixed(year: number): number {
  const months = Math.floor((235 * year - 234) / 19);
  const parts = 204 + 793 * (months % 1080);
  const hours = 5 + 12 * months + 793 * Math.floor(months / 1080) + Math.floor(parts / 1080);
  const day = 1 + 29 * months + Math.floor(hours / 24);
  const remainder = 1080 * (hours % 24) + (parts % 1080);
  let rh = day;
  if (remainder >= 19440 || (day % 7 === 2 && remainder >= 9924 && !isLeapYear(year)) || (day % 7 === 1 && remainder >= 16789 && isLeapYear(year - 1))) rh += 1;
  // Rosh Hashana never falls on Sunday, Wednesday or Friday (day % 7 of 0, 3, 5 with day 1 a Monday).
  if (rh % 7 === 0 || rh % 7 === 3 || rh % 7 === 5) rh += 1;
  return rh;
}

// Anchor: 1 Tishrei 5787 was Saturday 12 September 2026.
const ANCHOR_YEAR = 5787;
const ANCHOR_EPOCH_DAY = Math.round(Date.UTC(2026, 8, 12) / 86400000);
const FIXED_TO_EPOCH = ANCHOR_EPOCH_DAY - roshHashanaFixed(ANCHOR_YEAR);

/** Epoch day of 1 Tishrei. */
export function roshHashanaEpochDay(year: number): number {
  return roshHashanaFixed(year) + FIXED_TO_EPOCH;
}

export function daysInYear(year: number): number {
  return roshHashanaEpochDay(year + 1) - roshHashanaEpochDay(year);
}

/** Days in a month, numbered Nisan = 1 ... Elul = 6, Tishrei = 7 ... Adar = 12, Adar II = 13. */
export function daysInMonth(month: number, year: number): number {
  const len = daysInYear(year);
  switch (month) {
    case IYYAR: case TAMUZ: case ELUL: case TEVET: return 29;
    case NISAN: case SIVAN: case AV: case TISHREI: case SHVAT: return 30;
    case CHESHVAN: return len % 10 === 5 ? 30 : 29;
    case KISLEV: return len % 10 === 3 ? 29 : 30;
    case ADAR_I: return isLeapYear(year) ? 30 : 29;
    case ADAR_II: return 29;
    default: throw new RangeError(`bad month ${month}`);
  }
}

// The months of a year in the order they occur, starting with Tishrei.
export function monthsOfYear(year: number): number[] {
  return isLeapYear(year)
    ? [TISHREI, CHESHVAN, KISLEV, TEVET, SHVAT, ADAR_I, ADAR_II, NISAN, IYYAR, SIVAN, TAMUZ, AV, ELUL]
    : [TISHREI, CHESHVAN, KISLEV, TEVET, SHVAT, ADAR_I, NISAN, IYYAR, SIVAN, TAMUZ, AV, ELUL];
}

export interface HebrewDate { year: number; month: number; day: number }

export function hebrewDateOfEpochDay(epochDay: number): HebrewDate {
  let year = Math.floor((epochDay - ANCHOR_EPOCH_DAY) / 365.2468) + ANCHOR_YEAR;
  while (roshHashanaEpochDay(year) > epochDay) year--;
  while (roshHashanaEpochDay(year + 1) <= epochDay) year++;
  let left = epochDay - roshHashanaEpochDay(year);
  for (const month of monthsOfYear(year)) {
    const n = daysInMonth(month, year);
    if (left < n) return { year, month, day: left + 1 };
    left -= n;
  }
  throw new Error("unreachable: day beyond the year");
}

export function epochDayOfHebrew(year: number, month: number, day: number): number {
  let days = roshHashanaEpochDay(year);
  for (const m of monthsOfYear(year)) {
    if (m === month) return days + day - 1;
    days += daysInMonth(m, year);
  }
  throw new RangeError(`month ${month} does not exist in ${year}`);
}

/** 0 = Sunday ... 6 = Saturday. 1 January 1970 was a Thursday. */
export function weekdayOfEpochDay(epochDay: number): number {
  return (((epochDay + 4) % 7) + 7) % 7;
}
