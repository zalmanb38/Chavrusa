// Pure helpers for proposing a study time from a <input type="datetime-local">.
//
// The input's value is a wall-clock string with no zone ("2026-12-20T19:00").
// `new Date(value)` reads it in the BROWSER's zone, which is what the person
// typing means. Nothing here knows about the other member's zone: each member
// sees every instant in their own zone, so a 7 pm in New York proposal is
// shown as 2 am in Jerusalem. That is correct; this file only guards against
// values that are not a real, future wall-clock time.

export type ProposedTimeResult =
  | { ok: true; iso: string; ambiguous: boolean }
  | { ok: false; reason: "empty" | "invalid" | "nonexistent" | "past" | "too_far" };

/** How far ahead a time may be proposed. */
export const MAX_AHEAD_DAYS = 366;

const LOCAL_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

/** The wall-clock string the input would show for this instant, in the runtime's zone. */
export function toLocalInputValue(date: Date): string {
  return (
    `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** Value for the input's `min` attribute: the current minute, rounded up. */
export function localInputMin(now: Date): string {
  const next = new Date(now.getTime());
  next.setSeconds(0, 0);
  next.setMinutes(next.getMinutes() + 1);
  return toLocalInputValue(next);
}

/** Value for the input's `max` attribute. */
export function localInputMax(now: Date): string {
  return toLocalInputValue(new Date(now.getTime() + MAX_AHEAD_DAYS * 86_400_000));
}

/**
 * Validate and convert an input value. Rejects empty, malformed, impossible
 * calendar dates (31 February), wall-clock times skipped by a daylight-saving
 * change (they do not exist), times that are not in the future, and times
 * more than a year out. `ambiguous` is true for a wall-clock time that
 * happens twice when clocks go back; the earlier occurrence is used.
 */
export function parseProposedTime(value: string, now: Date): ProposedTimeResult {
  if (!value) return { ok: false, reason: "empty" };
  const m = LOCAL_INPUT.exec(value.trim());
  if (!m) return { ok: false, reason: "invalid" };

  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || h > 23 || mi > 59) return { ok: false, reason: "invalid" };

  const date = new Date(y, mo - 1, d, h, mi, 0, 0);
  if (Number.isNaN(date.getTime())) return { ok: false, reason: "invalid" };
  // A rolled-over calendar date (Feb 31 -> Mar 3) is not what was typed.
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) {
    return { ok: false, reason: "invalid" };
  }
  // The runtime moves a skipped DST wall time forward (02:30 -> 03:30).
  if (date.getHours() !== h || date.getMinutes() !== mi) {
    return { ok: false, reason: "nonexistent" };
  }

  const t = date.getTime();
  if (t <= now.getTime()) return { ok: false, reason: "past" };
  if (t > now.getTime() + MAX_AHEAD_DAYS * 86_400_000) return { ok: false, reason: "too_far" };

  const ambiguous = [30, 60].some(
    (minutes) => toLocalInputValue(new Date(t + minutes * 60_000)) === value.trim(),
  );

  return { ok: true, iso: date.toISOString(), ambiguous };
}

/** A stored proposal whose time has already passed cannot be confirmed. */
export function isSessionPast(scheduledAt: string, now: Date): boolean {
  const t = new Date(scheduledAt).getTime();
  return Number.isNaN(t) || t <= now.getTime();
}
