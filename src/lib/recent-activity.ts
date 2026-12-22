import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * "Recent activity": things the other member DID (a confirmed or cancelled session, a changed or skipped seder
 * week), read from notification_events (migration 0077). Fails closed: if the table does not exist yet the section
 * is simply absent ("off"); any other failure shows a section-level "unavailable", never an empty list that looks
 * like "nothing happened". A declined request writes nothing, so it can never appear here.
 */

export type ActivityKind =
  | "request_accepted"
  | "session_confirmed"
  | "session_rescheduled"
  | "session_cancelled"
  | "series_saved"
  | "series_changed"
  | "series_paused"
  | "series_resumed"
  | "series_ended"
  | "series_skipped"
  | "series_moved"
  | "series_week_restored";

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  connectionId: string;
  name: string;
  /** The session's time, or the moved time of a seder week. */
  detailAt: string | null;
  /** The seder week's date (YYYY-MM-DD). */
  detailDate: string | null;
  occurredAt: string;
  unread: boolean;
}

export type RecentActivityResult =
  | { status: "ok"; items: ActivityItem[] }
  | { status: "off" }
  | { status: "unavailable" };

const DAYS = 14;
export const MAX_ACTIVITY = 200;

type Person = { id: string; name: string } | null;
type Row = {
  id: string;
  kind: ActivityKind;
  connection_id: string;
  detail_at: string | null;
  detail_date: string | null;
  occurred_at: string;
  read_at: string | null;
  connection: { requester: Person; recipient: Person } | null;
};

export async function loadRecentActivity(
  supabase: Pick<SupabaseClient, "from">,
  me: string,
  nowMs: number = Date.now(),
): Promise<RecentActivityResult> {
  const since = new Date(nowMs - DAYS * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("notification_events")
    .select(
      "id, kind, connection_id, detail_at, detail_date, occurred_at, read_at, " +
        "connection:connection_id!inner(requester:requester_id!inner(id,name), recipient:recipient_id!inner(id,name))",
    )
    .eq("user_id", me)
    .gte("occurred_at", since)
    .order("occurred_at", { ascending: false })
    .limit(MAX_ACTIVITY);
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return { status: "off" };
    console.error("recent activity read failed", error.code);
    return { status: "unavailable" };
  }
  const items: ActivityItem[] = [];
  for (const r of (data ?? []) as unknown as Row[]) {
    const c = r.connection;
    if (!c?.requester || !c.recipient) continue; // a hidden member's events are not shown
    const other = c.requester.id === me ? c.recipient : c.recipient.id === me ? c.requester : null;
    if (!other) continue;
    items.push({
      id: r.id,
      kind: r.kind,
      connectionId: r.connection_id,
      name: other.name,
      detailAt: r.detail_at,
      detailDate: r.detail_date,
      occurredAt: r.occurred_at,
      unread: r.read_at === null,
    });
  }
  return { status: "ok", items };
}
