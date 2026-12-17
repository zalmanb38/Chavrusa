import type { SupabaseClient } from "@supabase/supabase-js";
import { claimNotification as claimInMemory, withinNotifyWindow } from "@/lib/notify-guard";

/**
 * One-shot notifications (an email or text to another member, an alert to
 * the admin inbox) are claimed in the database before they are sent, so any
 * number of server workers agree on a single sender. The SQL lives in
 * migration proposal 0054 (docs/proposals/0054_notification_claims.sql).
 *
 * Recovery rules, in one place:
 *  - "claimed": this worker may send, then must call finishNotification.
 *  - "duplicate": somebody else holds or finished it; send nothing.
 *  - "stale": the event is too old, or dated in the future; send nothing.
 *  - A worker that dies mid-send leaves a claim that nobody retries for
 *    member-facing kinds (a duplicate text costs money); it is marked
 *    "unknown" and surfaces in the table for a person to look at. Admin
 *    alerts opt in to one re-take (`retryInterrupted`).
 *  - "unavailable": the database refused (error). Nothing is sent: the
 *    cost of a missed courtesy email is lower than a possible duplicate.
 *  - "local": the proposed migration is not applied yet (function missing).
 *    Behaviour is then exactly what shipped before: a best-effort memo in
 *    this process plus the freshness window. Logged so it is visible.
 */
export type ClaimOutcome = "claimed" | "duplicate" | "stale" | "unavailable" | "local";

export type FinishStatus = "sent" | "skipped" | "failed" | "unknown" | "released";

export interface ClaimRequest {
  key: string;
  kind: string;
  /** When the event row was written (database timestamp). */
  writtenAt: string;
  retryInterrupted?: boolean;
}

const MISSING_FUNCTION = /PGRST202|42883|could not find the function|does not exist/i;

export async function claimDurable(
  admin: SupabaseClient,
  { key, kind, writtenAt, retryInterrupted = false }: ClaimRequest,
): Promise<ClaimOutcome> {
  try {
    const { data, error } = await admin.rpc("claim_notification", {
      p_key: key,
      p_kind: kind,
      p_written_at: writtenAt,
      p_retry_interrupted: retryInterrupted,
    });
    if (error) {
      if (MISSING_FUNCTION.test(`${error.code ?? ""} ${error.message ?? ""}`)) {
        console.error("notification-claims: durable claim not installed, using in-process fallback");
        if (!withinNotifyWindow(writtenAt)) return "stale";
        return claimInMemory(`${key}`) ? "local" : "duplicate";
      }
      console.error("notification-claims: claim failed", error.message);
      return "unavailable";
    }
    if (data === "claimed" || data === "duplicate" || data === "stale") return data;
    console.error("notification-claims: unexpected claim result", data);
    return "unavailable";
  } catch (error) {
    console.error("notification-claims: claim threw", error);
    return "unavailable";
  }
}

/** Records how a claimed notification ended. Never throws. */
export async function finishDurable(
  admin: SupabaseClient,
  key: string,
  status: FinishStatus,
  detail?: string,
): Promise<void> {
  try {
    const { error } = await admin.rpc("finish_notification", {
      p_key: key,
      p_status: status,
      p_detail: detail ?? null,
    });
    if (error && !MISSING_FUNCTION.test(`${error.code ?? ""} ${error.message ?? ""}`)) {
      console.error("notification-claims: finish failed", error.message);
    }
  } catch (error) {
    console.error("notification-claims: finish threw", error);
  }
}
