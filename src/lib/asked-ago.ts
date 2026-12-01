/**
 * How long ago a request was sent, in the coarsest unit that still
 * carries the point.
 *
 * A request from this morning and one from five weeks ago are not the
 * same request, and the page has always loaded `created_at` and thrown
 * it away. Nobody needs "asked 37 days ago", so days give way to weeks
 * and weeks to months.
 *
 * `now` is a parameter with a default rather than a clock read inside a
 * component: reading the clock during render is impure, and this way the
 * result is testable and the caller stays pure.
 */
export type AskedAgo =
  | { key: "askedToday"; count: number }
  | { key: "askedDays"; count: number }
  | { key: "askedWeeks"; count: number }
  | { key: "askedMonths"; count: number };

const DAY_MS = 86_400_000;

export function askedAgo(createdAt: string, now: number = Date.now()): AskedAgo {
  const days = Math.max(
    0,
    Math.floor((now - new Date(createdAt).getTime()) / DAY_MS),
  );
  if (days === 0) return { key: "askedToday", count: 0 };
  if (days < 7) return { key: "askedDays", count: days };
  if (days < 31) return { key: "askedWeeks", count: Math.floor(days / 7) };
  return { key: "askedMonths", count: Math.floor(days / 30) };
}
