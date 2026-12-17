export type ConnectStatus =
  | "none"
  | "pending_sent"
  | "pending_received"
  | "matched"
  | "declined";

export interface ConnectRequestRow {
  id: string;
  requester_id: string;
  recipient_id: string;
  status: "pending" | "accepted" | "declined" | "admin_resolved";
  updated_at: string;
}

export interface ConnectInfo {
  status: ConnectStatus;
  requestId: string | null;
  // When a "declined" status lifts, as an ISO string so it survives the
  // server/client boundary. Null for every other status.
  retryAfter: string | null;
}

// How long after a decline before the same person may ask again. Mirrors
// the interval in connect_request_cooldown_clear (migration 0025), which
// is what actually enforces it — this only decides when to offer the
// button again.
export const DECLINE_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

// When a pair has more than one row — a decline and a later request, or
// requests in both directions — the live relationship wins.
const PRECEDENCE: Record<ConnectStatus, number> = {
  matched: 4,
  pending_received: 3,
  pending_sent: 2,
  declined: 1,
  none: 0,
};

// Builds a lookup of "other user id" -> relationship status, from every
// connect_requests row (in either direction) involving `userId`.
export function buildConnectStatusMap(
  rows: ConnectRequestRow[],
  userId: string,
  now: number = Date.now(),
): Map<string, ConnectInfo> {
  const map = new Map<string, ConnectInfo>();

  for (const row of rows) {
    const otherId = row.requester_id === userId ? row.recipient_id : row.requester_id;

    let status: ConnectStatus;
    let retryAfter: string | null = null;
    if (row.status === "accepted") {
      status = "matched";
    } else if (row.status === "declined") {
      // Only the person who was declined waits out the cooldown. The
      // person who declined is free to ask the other way whenever they
      // change their mind.
      const liftsAt = new Date(row.updated_at).getTime() + DECLINE_COOLDOWN_MS;
      const coolingDown = row.requester_id === userId && now < liftsAt;
      status = coolingDown ? "declined" : "none";
      if (coolingDown) {
        retryAfter = new Date(liftsAt).toISOString();
      }
    } else if (row.requester_id === userId) {
      status = "pending_sent";
    } else {
      status = "pending_received";
    }

    const existing = map.get(otherId);
    if (!existing || PRECEDENCE[status] > PRECEDENCE[existing.status]) {
      map.set(otherId, {
        status,
        requestId: status === "none" ? null : row.id,
        retryAfter,
      });
    }
  }

  return map;
}

/**
 * What a member's own page should say, judged just before sending a request,
 * from every request row between the two people. Returns the live status
 * (matched, or a request already waiting either way) when sending would
 * duplicate it, and null when sending is fine.
 *
 * The database stops a second request in the SAME direction, but nothing
 * stops one the other way: while A's request to B is pending, a stale page
 * lets B ask A too, and once both are accepted the pair has two matches and
 * two threads. A page that is out of date is how that happens, so the
 * button looks at the current rows first.
 */
export function liveStatusBeforeSend(
  rows: ConnectRequestRow[],
  userId: string,
  otherId: string,
  now: number = Date.now(),
): { status: ConnectStatus; requestId: string | null } | null {
  // Only requests that are waiting or accepted are live. An admin-resolved
  // or declined row is history, and must not read as a pending request.
  const live = rows.filter((r) => r.status === "pending" || r.status === "accepted");
  const info = buildConnectStatusMap(live, userId, now).get(otherId);
  if (!info) return null;
  return info.status === "matched" ||
    info.status === "pending_sent" ||
    info.status === "pending_received"
    ? { status: info.status, requestId: info.requestId }
    : null;
}

/** Postgres unique_violation, as PostgREST reports it. */
export function isDuplicateRowError(error: { code?: string } | null | undefined): boolean {
  return error?.code === "23505";
}

/**
 * Did an update to a request change a row? PostgREST reports success with an
 * empty result when nothing matched, which is what an answer to a request
 * that has since been answered, ended or withdrawn looks like.
 */
export function answerApplied(updated: readonly unknown[] | null | undefined): boolean {
  return Array.isArray(updated) && updated.length > 0;
}

export type LookupOutcome =
  | { kind: "failed"; message: string }
  | { kind: "live"; live: NonNullable<ReturnType<typeof liveStatusBeforeSend>> }
  | { kind: "clear" };

/**
 * Turns the answer to "what requests exist between us?" into a decision.
 * A lookup that failed is its own outcome: it must never be read as an
 * empty result, which would send a request on the strength of not knowing.
 */
export function decideFromLookup(
  result: { data: ConnectRequestRow[] | null; error: { message: string } | null },
  userId: string,
  otherId: string,
  now: number = Date.now(),
): LookupOutcome {
  if (result.error) return { kind: "failed", message: result.error.message };
  const live = liveStatusBeforeSend(result.data ?? [], userId, otherId, now);
  return live ? { kind: "live", live } : { kind: "clear" };
}
