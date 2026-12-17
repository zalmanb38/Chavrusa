// Recurring weekly seder: pure schedule arithmetic. DISABLED FOUNDATION.
//
// Nothing in the app imports this file and RECURRING_SEDARIM_ENABLED stays
// false until the design in /mnt/project-files/schedule-qa-01/recurring-sedarim-design.md
// is accepted. No reminders, no UI, no database writes live here.
//
// A series is anchored to ONE IANA zone (the zone its owner chose). Each
// weekly occurrence is "weekday at HH:mm in that zone", so when the anchor
// zone changes its clocks the occurrence keeps its wall time and the UTC
// instant moves. The other member sees the instant in their own zone, so
// during weeks when the two zones disagree about DST their local time
// shifts by the difference (typically one hour); that is inherent to a
// fixed-wall-time series and is surfaced via `localShiftFor`.

export const RECURRING_SEDARIM_ENABLED = false;

export interface SederSeries {
  /** IANA zone the wall time is defined in, e.g. "America/New_York". */
  zone: string;
  /** 0 = Sunday ... 6 = Saturday, in the anchor zone. */
  weekday: number;
  /** "HH:mm" wall time in the anchor zone. */
  startLocal: string;
  minutes: number;
  /** First local date (YYYY-MM-DD) the series may occur on. */
  startsOn: string;
  /** Series is paused for local dates strictly before this (YYYY-MM-DD). */
  pausedUntil?: string | null;
  /** Local dates (YYYY-MM-DD) skipped for one week only. */
  skipped?: readonly string[];
  /** One-off moves: original local date -> replacement start instant (ISO). */
  moved?: Readonly<Record<string, string>>;
  /** Series ended on/after this local date. */
  endsOn?: string | null;
}

export interface SederOccurrence {
  localDate: string; // anchor-zone date the rule produced (not moved)
  startUtc: string;
  endUtc: string;
  /** Wall time did not exist (spring forward); start moved to the gap's end. */
  dstGapShifted: boolean;
  /** Wall time happened twice (fall back); the earlier one is used. */
  dstAmbiguous: boolean;
  /** The seder runs past local midnight in the anchor zone. */
  crossesMidnight: boolean;
  status: "scheduled" | "moved";
}

const offsetFormat = new Map<string, Intl.DateTimeFormat>();
function fmt(zone: string): Intl.DateTimeFormat {
  let f = offsetFormat.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, calendar: "gregory", hourCycle: "h23",
      year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric",
    });
    offsetFormat.set(zone, f);
  }
  return f;
}

/** Zone offset from UTC in minutes at an instant. */
export function zoneOffsetMinutes(utcMs: number, zone: string): number {
  const p = Object.fromEntries(
    fmt(zone).formatToParts(new Date(utcMs)).map((x) => [x.type, Number(x.value)]),
  );
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}

export interface ZonedResult { utcMs: number; gapShifted: boolean; ambiguous: boolean }

/** Convert a wall time in `zone` to an instant, defining gap and overlap. */
export function zonedWallToUtc(
  y: number, mo: number, d: number, h: number, mi: number, zone: string,
): ZonedResult {
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  // Candidate instants for this wall time use each offset seen nearby.
  const offsets = new Set([
    zoneOffsetMinutes(wall - 86_400_000, zone),
    zoneOffsetMinutes(wall + 86_400_000, zone),
  ]);
  const valid = [...offsets]
    .map((o) => wall - o * 60000)
    .filter((t) => zoneOffsetMinutes(t, zone) === (wall - t) / 60000)
    .sort((a, b) => a - b);
  if (valid.length >= 1) return { utcMs: valid[0], gapShifted: false, ambiguous: valid.length > 1 };
  // Gap (clocks jump forward): no offset reproduces the wall time. Apply the
  // pre-gap (smaller) offset, which lands the same distance past the gap.
  return { utcMs: wall - Math.min(...offsets) * 60000, gapShifted: true, ambiguous: false };
}

function parseDate(s: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`bad local date ${s}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}
function ymd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
function localDateOf(utcMs: number, zone: string): string {
  const p = Object.fromEntries(fmt(zone).formatToParts(new Date(utcMs)).map((x) => [x.type, Number(x.value)]));
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/**
 * Up to `count` occurrences whose local date is >= `fromLocalDate`
 * (YYYY-MM-DD, anchor zone). Skipped weeks and the paused period produce
 * nothing; moved weeks keep their original `localDate` and a new start.
 */
export function occurrences(series: SederSeries, fromLocalDate: string, count: number): SederOccurrence[] {
  const [hh, mm] = series.startLocal.split(":").map(Number);
  if (!(hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) || !(series.minutes > 0)) return [];
  const floor = [fromLocalDate, series.startsOn, series.pausedUntil ?? ""].sort().pop()!;
  const [fy, fm, fd] = parseDate(floor);
  let cursor = Date.UTC(fy, fm - 1, fd);
  while (new Date(cursor).getUTCDay() !== series.weekday) cursor += 86_400_000;

  const out: SederOccurrence[] = [];
  for (let guard = 0; out.length < count && guard < 600; guard++, cursor += 7 * 86_400_000) {
    const localDate = ymd(cursor);
    if (series.endsOn && localDate >= series.endsOn) break;
    if (series.skipped?.includes(localDate)) continue;
    const [y, mo, d] = parseDate(localDate);
    const z = zonedWallToUtc(y, mo, d, hh, mm, series.zone);
    const movedTo = series.moved?.[localDate];
    const startMs = movedTo ? new Date(movedTo).getTime() : z.utcMs;
    if (Number.isNaN(startMs)) continue;
    const endMs = startMs + series.minutes * 60000;
    out.push({
      localDate,
      startUtc: new Date(startMs).toISOString(),
      endUtc: new Date(endMs).toISOString(),
      dstGapShifted: !movedTo && z.gapShifted,
      dstAmbiguous: !movedTo && z.ambiguous,
      crossesMidnight: localDateOf(startMs, series.zone) !== localDateOf(endMs - 1, series.zone),
      status: movedTo ? "moved" : "scheduled",
    });
  }
  return out;
}

/**
 * How far an occurrence's wall time in `viewerZone` differs from the same
 * series' wall time in that zone on the series' first occurrence, in
 * minutes. Non-zero only in weeks where the two zones disagree about DST.
 */
export function localShiftFor(a: SederOccurrence, baseline: SederOccurrence, viewerZone: string): number {
  const minuteOfDay = (iso: string) => {
    const t = new Date(iso).getTime();
    return (((t / 60000 + zoneOffsetMinutes(t, viewerZone)) % 1440) + 1440) % 1440;
  };
  let diff = minuteOfDay(a.startUtc) - minuteOfDay(baseline.startUtc);
  if (diff >= 720) diff -= 1440;
  if (diff < -720) diff += 1440;
  return Math.round(diff);
}

export interface ZonedResult { utcMs: number; gapShifted: boolean; ambiguous: boolean }

/** Convert a wall time in `zone` to an instant, defining gap and overlap. */
export function zonedWallToUtc(
  y: number, mo: number, d: number, h: number, mi: number, zone: string,
): ZonedResult {
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  // Candidate instants for this wall time use each offset seen nearby.
  const offsets = new Set([
    zoneOffsetMinutes(wall - 86_400_000, zone),
    zoneOffsetMinutes(wall + 86_400_000, zone),
  ]);
  const valid = [...offsets]
    .map((o) => wall - o * 60000)
    .filter((t) => zoneOffsetMinutes(t, zone) === (wall - t) / 60000)
    .sort((a, b) => a - b);
  if (valid.length >= 1) return { utcMs: valid[0], gapShifted: false, ambiguous: valid.length > 1 };
  // Gap (clocks jump forward): no offset reproduces the wall time. Apply the
  // pre-gap (smaller) offset, which lands the same distance past the gap.
  return { utcMs: wall - Math.min(...offsets) * 60000, gapShifted: true, ambiguous: false };
}

function parseDate(s: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`bad local date ${s}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}
function ymd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
function localDateOf(utcMs: number, zone: string): string {
  const p = Object.fromEntries(fmt(zone).formatToParts(new Date(utcMs)).map((x) => [x.type, Number(x.value)]));
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/**
 * Up to `count` occurrences whose local date is >= `fromLocalDate`
 * (YYYY-MM-DD, anchor zone). Skipped weeks and the paused period produce
 * nothing; moved weeks keep their original `localDate` and a new start.
 */
export function occurrences(series: SederSeries, fromLocalDate: string, count: number): SederOccurrence[] {
  const [hh, mm] = series.startLocal.split(":").map(Number);
  if (!(hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) || !(series.minutes > 0)) return [];
  const floor = [fromLocalDate, series.startsOn, series.pausedUntil ?? ""].sort().pop()!;
  const [fy, fm, fd] = parseDate(floor);
  let cursor = Date.UTC(fy, fm - 1, fd);
  while (new Date(cursor).getUTCDay() !== series.weekday) cursor += 86_400_000;

  const out: SederOccurrence[] = [];
  for (let guard = 0; out.length < count && guard < 600; guard++, cursor += 7 * 86_400_000) {
    const localDate = ymd(cursor);
    if (series.endsOn && localDate >= series.endsOn) break;
    if (series.skipped?.includes(localDate)) continue;
    const [y, mo, d] = parseDate(localDate);
    const z = zonedWallToUtc(y, mo, d, hh, mm, series.zone);
    const movedTo = series.moved?.[localDate];
    const startMs = movedTo ? new Date(movedTo).getTime() : z.utcMs;
    if (Number.isNaN(startMs)) continue;
    const endMs = startMs + series.minutes * 60000;
    out.push({
      localDate,
      startUtc: new Date(startMs).toISOString(),
      endUtc: new Date(endMs).toISOString(),
      dstGapShifted: !movedTo && z.gapShifted,
      dstAmbiguous: !movedTo && z.ambiguous,
      crossesMidnight: localDateOf(startMs, series.zone) !== localDateOf(endMs - 1, series.zone),
      status: movedTo ? "moved" : "scheduled",
    });
  }
  return out;
}

/**
 * How far an occurrence's wall time in `viewerZone` differs from the same
 * series' wall time in that zone on the series' first occurrence, in
 * minutes. Non-zero only in weeks where the two zones disagree about DST.
 */
export function localShiftFor(a: SederOccurrence, baseline: SederOccurrence, viewerZone: string): number {
  const wall = (iso: string) => {
    const t = new Date(iso).getTime();
    return t / 60000 + zoneOffsetMinutes(t, viewerZone);
  };
  return Math.round(wall(a.startUtc) % 1440 - wall(baseline.startUtc) % 1440);
}
