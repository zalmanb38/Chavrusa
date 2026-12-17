import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dispatch } from "@/lib/email";

/**
 * One-shot notifications (an email or text to another member, an alert to
 * the admin inbox) are claimed in the database before they are sent, so any
 * number of server workers agree on a single sender. The SQL is migration
 * migration 0054 (supabase/migrations/0054_notification_claims.sql); the number
 * is provisional.
 *
 * Rules, in one place:
 *  - "claimed" returns a token. Only the holder of the current token can
 *    finish the claim; a worker whose claim was re-taken cannot overwrite
 *    the newer one (finishDurable then returns false).
 *  - "duplicate": somebody else holds or finished it; send nothing.
 *  - "stale": the event is too old, or dated in the future; send nothing.
 *  - "unavailable": the database refused, or the claim functions are not
 *    installed. FAILS CLOSED: nothing is sent and the route answers 503.
 *    Apply the migration before merging this code.
 *  - After a send, report what is known (outcomeFor): provably not sent
 *    ("refused" final, "deferred" retryable) versus ambiguous (may have been
 *    delivered; never resent, goes to the human review queue).
 *  - A worker that dies mid-send leaves a claim nobody retries for member
 *    kinds (it becomes "unknown" in the review queue); admin alerts may
 *    re-take. Retries across all attempts are bounded in the database.
 */
export type ClaimOutcome = "claimed" | "duplicate" | "stale" | "unavailable";

export interface Claim {
  outcome: ClaimOutcome;
  /** Present when outcome is "claimed". */
  token?: string;
}

export type FinishStatus = "sent" | "skipped" | "failed" | "released" | "unknown";

export interface ClaimRequest {
  key: string;
  kind: string;
  /** When the event row was written (a database timestamp). */
  writtenAt: string;
  /** Admin kinds only: allow a stalled claim to be re-taken. */
  retryInterrupted?: boolean;
}

export async function claimDurable(
  admin: SupabaseClient,
  { key, kind, writtenAt, retryInterrupted = false }: ClaimRequest,
): Promise<Claim> {
  try {
    const { data, error } = await admin.rpc("claim_notification", {
      p_key: key,
      p_kind: kind,
      p_written_at: writtenAt,
      p_retry_interrupted: retryInterrupted,
    });
    if (error) {
      console.error("notification-claims: claim failed", error.code, error.message);
      return { outcome: "unavailable" };
    }
    const row = (Array.isArray(data) ? data[0] : data) as
      | { outcome?: string; token?: string | null }
      | null
      | undefined;
    if (row?.outcome === "claimed" && typeof row.token === "string" && row.token) {
      return { outcome: "claimed", token: row.token };
    }
    if (row?.outcome === "duplicate" || row?.outcome === "stale") {
      return { outcome: row.outcome };
    }
    console.error("notification-claims: unexpected claim result", JSON.stringify(row));
    return { outcome: "unavailable" };
  } catch (error) {
    console.error("notification-claims: claim threw", error);
    return { outcome: "unavailable" };
  }
}

/**
 * Records how a claimed notification ended. Never throws. Returns false
 * when the claim is no longer ours (re-taken by another worker) or the
 * database could not be reached.
 */
export async function finishDurable(
  admin: SupabaseClient,
  key: string,
  token: string,
  status: FinishStatus,
  detail?: string,
): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc("finish_notification", {
      p_key: key,
      p_token: token,
      p_status: status,
      p_detail: detail ?? null,
    });
    if (error) {
      console.error("notification-claims: finish failed", error.message);
      return false;
    }
    return data === true;
  } catch (error) {
    console.error("notification-claims: finish threw", error);
    return false;
  }
}

/**
 * What to record after a delivery attempt. Worst case wins:
 * ambiguous (may have gone out) over deferred (provably not sent, retry
 * allowed) over refused (provably not sent, final).
 */
export function outcomeFor(result: {
  emailSent: boolean;
  smsSent: boolean;
  failures: readonly Dispatch[];
}): FinishStatus {
  if (result.emailSent || result.smsSent) return "sent";
  if (result.failures.includes("ambiguous")) return "unknown";
  if (result.failures.includes("deferred")) return "released";
  if (result.failures.includes("refused")) return "failed";
  return "skipped";
}
