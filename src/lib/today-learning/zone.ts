// Which civil date is "today" for a member. A saved time zone is authoritative. A member who has not saved
// settings gets their browser's date instead, passed once as ?d=YYYY-MM-DD by TodayZoneSync (nothing is stored, no
// cookie); with neither, UTC is used. A passed date is believed only when it is within a day of the server's own
// UTC date, which is every real time zone.

export interface Civil { y: number; m: number; d: number }

export function parseDateParam(value: unknown, now: number = Date.now()): Civil | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const at = Date.UTC(y, mo - 1, d);
  const back = new Date(at);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  const utcToday = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  if (Math.abs(at - utcToday) > 86400000) return null;
  return { y, m: mo, d };
}

// ─── Previous day / next day / back to today ───────────────────────────────────────────────────────────────────────
// ?d=YYYY-MM-DD names the day being viewed, for every member. It never changes a saved time zone or the Israel/Diaspora
// choice: today is still worked out from the saved zone, and "back to today" simply drops the parameter.

// The Rambam and Sefer Hamitzvos cycles began on 29 April 1984 (Hebcal refuses earlier dates), so that is the first day.
const MIN_AT = Date.UTC(1984, 3, 29);
const MAX_AT = Date.UTC(2200, 11, 31);

/** Any real calendar date from 29 April 1984 to the end of 2200 (the range every program is defined for). */
export function parseAnyDate(value: unknown): Civil | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const back = new Date(Date.UTC(y, mo - 1, d));
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  if (back.getTime() < MIN_AT || back.getTime() > MAX_AT) return null;
  return { y, m: mo, d };
}

export function isoOf(c: Civil): string {
  return `${c.y}-${String(c.m).padStart(2, "0")}-${String(c.d).padStart(2, "0")}`;
}

export function shiftDay(c: Civil, delta: number): Civil {
  const t = new Date(Date.UTC(c.y, c.m - 1, c.d + delta));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

export function sameDay(a: Civil, b: Civil): boolean {
  return a.y === b.y && a.m === b.m && a.d === b.d;
}

export interface DayNav {
  /** ?d= value for the previous / next day, or null at the edge of the supported range. */
  prev: string | null;
  next: string | null;
  /** True when the viewed day is not today (so "back to today" is offered). */
  away: boolean;
}

/**
 * `today` is the member's own today (from the saved zone). For a member with no saved zone it is the server's UTC date,
 * so "away" is only claimed when the viewed day is more than a day from it (every real time zone is within a day).
 */
export function dayNav(viewed: Civil, today: Civil, savedZone: boolean): DayNav {
  const ok = (c: Civil) => Date.UTC(c.y, c.m - 1, c.d) >= MIN_AT && Date.UTC(c.y, c.m - 1, c.d) <= MAX_AT;
  const prev = shiftDay(viewed, -1);
  const next = shiftDay(viewed, 1);
  const gap = Math.abs(Date.UTC(viewed.y, viewed.m - 1, viewed.d) - Date.UTC(today.y, today.m - 1, today.d)) / 86400000;
  return { prev: ok(prev) ? isoOf(prev) : null, next: ok(next) ? isoOf(next) : null, away: savedZone ? gap !== 0 : gap > 1 };
}
