/**
 * In-process fallback for the durable claims in notification-claims.ts
 * (used only while migration proposal 0054 is not applied).
 *
 * Replay protection for the notification routes, which let a signed-in
 * member ask for an email or text to be sent to someone else after an
 * action. The route re-checks the database row, but the same valid row can
 * be posted again and again; each replay would email or text the other
 * person (and a text costs money).
 *
 * Two cheap, migration-free guards:
 *  - a freshness window: only a row written in the last few minutes can
 *    trigger its notification (the browser calls straight after the write);
 *  - a best-effort in-memory memo per server instance: the same row state
 *    notifies once. It does not span instances, so it narrows replays
 *    rather than ending them; a once-only stamp on the row (a migration,
 *    proposed separately) would close the gap completely.
 */
export const NOTIFY_WINDOW_MS = 10 * 60 * 1000;
const MEMO_TTL_MS = NOTIFY_WINDOW_MS;
const MEMO_MAX = 2000;

const seen = new Map<string, number>();

/** True while a row written at `writtenAt` may still trigger a notification. */
export function withinNotifyWindow(writtenAt: string, now = Date.now()): boolean {
  const age = now - new Date(writtenAt).getTime();
  // A negative age is a timestamp in the future: never fresh.
  return Number.isFinite(age) && age >= 0 && age <= NOTIFY_WINDOW_MS;
}

/**
 * Records that `key` is being notified. Returns false if it already was
 * (within the memo window), so the caller should skip sending.
 */
export function claimNotification(key: string, now = Date.now()): boolean {
  for (const [k, at] of seen) {
    if (now - at > MEMO_TTL_MS || seen.size > MEMO_MAX) seen.delete(k);
    else break; // Map keeps insertion order: the rest are newer
  }
  if (seen.has(key)) return false;
  seen.set(key, now);
  return true;
}

export function resetNotificationMemo(): void {
  seen.clear();
}
