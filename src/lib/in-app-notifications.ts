import type { SupabaseClient } from "@supabase/supabase-js";
import { occurrences, type SederSeries } from "@/lib/recurring-seder";

/**
 * In-app notifications are DERIVED, never stored: every item is a live
 * reading of rows the member can already see under existing RLS, so a
 * count cannot drift from the facts it summarises and nothing here needs
 * a table of its own. (Accepted/declined history needs a "seen" marker and
 * is specified separately, review-only.)
 *
 * Every query is scoped twice: by RLS, and explicitly to the viewer's own
 * id where a column allows it. Nothing here uses a privileged client.
 */

export type NotificationKind = "request" | "message" | "session" | "upcoming";

export interface NotificationItem {
  kind: NotificationKind;
  /** Stable React key. */
  key: string;
  /** connect_requests.id — the request, or the accepted connection. */
  requestId: string;
  name: string;
  /** Unread messages in this thread (message items only). */
  count?: number;
  /** ISO instant (upcoming and session items). */
  at?: string;
  /** Arrived in the last 24 hours (requests, proposed sessions). A cue only; never part of a count. */
  fresh?: boolean;
}

export type NotificationsResult =
  | { status: "ok"; needs: NotificationItem[]; upcoming: NotificationItem[] }
  | { status: "unavailable" };

export type NeedsCountResult =
  | { status: "ok"; count: number; unreadMessages: number }
  | { status: "unavailable" };

const WEEK_MS = 7 * 86_400_000;
const MAX_ROWS = 200;

type Client = Pick<SupabaseClient, "from">;

interface UnreadRow { connect_request_id: string }
interface SessionRow { updated_at?: string; id: string; connect_request_id: string; scheduled_at: string; proposed_by: string; status: string }
interface RequestRow { id: string; created_at?: string; requester_id: string; recipient_id: string; status: string }

/** Distinct threads that hold at least one unread message from the other member. */
export function unreadThreads(rows: UnreadRow[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.connect_request_id, (out.get(r.connect_request_id) ?? 0) + 1);
  return out;
}

/**
 * The header count, cheaply: pending requests to me + threads with unread
 * messages + sessions the other member proposed that wait for me. Three
 * small reads; the unread-message total (the Requests badge) rides on the
 * same rows, so the header costs no extra query for it.
 *
 * "unavailable" is returned, never 0, when any read fails — a failed read
 * must not look like an empty inbox.
 */
export async function loadNeedsCount(supabase: Client, userId: string, nowMs = Date.now()): Promise<NeedsCountResult> {
  const [req, unread, sess] = await Promise.all([
    supabase.from("connect_requests").select("id", { count: "exact", head: true }).eq("recipient_id", userId).eq("status", "pending"),
    supabase.from("messages").select("connect_request_id").neq("sender_id", userId).is("read_at", null).limit(MAX_ROWS),
    // Inner join on an accepted connection: a cancelled, past or unmatched
    // session never counts.
    supabase
      .from("study_sessions")
      .select("id, connect_request:connect_request_id!inner(status)")
      .eq("status", "proposed")
      .neq("proposed_by", userId)
      .gte("scheduled_at", new Date(nowMs).toISOString())
      .eq("connect_request.status", "accepted")
      .limit(MAX_ROWS),
  ]);
  if (req.error || unread.error || sess.error) return { status: "unavailable" };
  const rows = (unread.data ?? []) as UnreadRow[];
  return {
    status: "ok",
    count: (req.count ?? 0) + unreadThreads(rows).size + (sess.data?.length ?? 0),
    unreadMessages: rows.length,
  };
}

function isFresh(iso: string | undefined, nowMs: number): boolean {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) && nowMs - t >= 0 && nowMs - t < 86_400_000;
}

function localDate(ms: number, zone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

/** Full lists for the /notifications page. */
export async function loadNotifications(supabase: Client, userId: string, nowMs = Date.now()): Promise<NotificationsResult> {
  const nowIso = new Date(nowMs).toISOString();
  const weekIso = new Date(nowMs + WEEK_MS).toISOString();

  const [req, unread, proposed, confirmed, series] = await Promise.all([
    supabase.from("connect_requests").select("id, created_at, requester_id, recipient_id, status").eq("recipient_id", userId).eq("status", "pending").order("created_at", { ascending: false }).limit(MAX_ROWS),
    supabase.from("messages").select("connect_request_id").neq("sender_id", userId).is("read_at", null).limit(MAX_ROWS),
    supabase.from("study_sessions").select("id, connect_request_id, scheduled_at, proposed_by, status, updated_at").eq("status", "proposed").neq("proposed_by", userId).gte("scheduled_at", nowIso).order("scheduled_at").limit(MAX_ROWS),
    supabase.from("study_sessions").select("id, connect_request_id, scheduled_at, proposed_by, status").eq("status", "confirmed").gte("scheduled_at", nowIso).lte("scheduled_at", weekIso).order("scheduled_at").limit(MAX_ROWS),
    supabase.from("recurring_sedarim").select("id, connect_request_id, zone, weekday, start_local, minutes, starts_on, paused_until, ends_on").is("ends_on", null).limit(MAX_ROWS),
  ]);
  // The recurring tables may not exist in every environment; a missing
  // table there is "no series", not an outage of the whole page.
  const seriesMissing = !!series.error && /relation|does not exist|schema cache/i.test(series.error.message ?? "");
  if (req.error || unread.error || proposed.error || confirmed.error || (series.error && !seriesMissing)) {
    return { status: "unavailable" };
  }

  const reqRows = (req.data ?? []) as RequestRow[];
  const unreadMap = unreadThreads((unread.data ?? []) as UnreadRow[]);
  const proposedRows = (proposed.data ?? []) as SessionRow[];
  const confirmedRows = (confirmed.data ?? []) as SessionRow[];
  const seriesRows = (series.data ?? []) as {
    id: string; connect_request_id: string; zone: string; weekday: number; start_local: string;
    minutes: number; starts_on: string; paused_until: string | null;
  }[];

  // One read resolves who is on the other side of every accepted connection involved.
  const connectionIds = [...new Set([
    ...unreadMap.keys(),
    ...proposedRows.map((s) => s.connect_request_id),
    ...confirmedRows.map((s) => s.connect_request_id),
    ...seriesRows.map((s) => s.connect_request_id),
  ])];
  const accepted = new Map<string, string>(); // connection id -> other member id
  if (connectionIds.length) {
    const { data, error } = await supabase.from("connect_requests").select("id, requester_id, recipient_id, status").in("id", connectionIds).eq("status", "accepted");
    if (error) return { status: "unavailable" };
    for (const r of (data ?? []) as RequestRow[]) accepted.set(r.id, r.requester_id === userId ? r.recipient_id : r.requester_id);
  }
  const otherIds = [...new Set([...reqRows.map((r) => r.requester_id), ...accepted.values()])];
  const names = new Map<string, string>();
  if (otherIds.length) {
    // RLS hides anyone who blocked the viewer, so their rows drop out below.
    const { data, error } = await supabase.from("profiles").select("id, name").in("id", otherIds);
    if (error) return { status: "unavailable" };
    for (const p of (data ?? []) as { id: string; name: string }[]) names.set(p.id, p.name);
  }

  const needs: NotificationItem[] = [];
  for (const r of reqRows) {
    const name = names.get(r.requester_id);
    if (name) needs.push({ kind: "request", key: `r:${r.id}`, requestId: r.id, name, at: r.created_at, fresh: isFresh(r.created_at, nowMs) });
  }
  for (const [id, count] of unreadMap) {
    const other = accepted.get(id);
    const name = other ? names.get(other) : undefined;
    if (name) needs.push({ kind: "message", key: `m:${id}`, requestId: id, name, count });
  }
  for (const s of proposedRows) {
    const other = accepted.get(s.connect_request_id);
    const name = other ? names.get(other) : undefined;
    if (name) needs.push({ kind: "session", key: `s:${s.id}`, requestId: s.connect_request_id, name, at: s.scheduled_at, fresh: isFresh(s.updated_at, nowMs) });
  }

  const upcoming: NotificationItem[] = [];
  for (const s of confirmedRows) {
    const other = accepted.get(s.connect_request_id);
    const name = other ? names.get(other) : undefined;
    if (name) upcoming.push({ kind: "upcoming", key: `u:${s.id}`, requestId: s.connect_request_id, name, at: s.scheduled_at });
  }

  // Recurring sedarim: expand a week ahead from the series' own zone, with
  // that series' skips and one-off moves applied.
  const liveSeries = seriesRows.filter((s) => accepted.has(s.connect_request_id));
  if (liveSeries.length) {
    const { data: exc, error } = await supabase.from("recurring_seder_exceptions").select("series_id, local_date, kind, moved_start_at").in("series_id", liveSeries.map((s) => s.id));
    if (error) return { status: "unavailable" };
    const byId = new Map<string, { skipped: string[]; moved: Record<string, string> }>();
    for (const e of (exc ?? []) as { series_id: string; local_date: string; kind: string; moved_start_at: string | null }[]) {
      const x = byId.get(e.series_id) ?? { skipped: [], moved: {} };
      if (e.kind === "skip") x.skipped.push(e.local_date);
      else if (e.moved_start_at) x.moved[e.local_date] = e.moved_start_at;
      byId.set(e.series_id, x);
    }
    for (const s of liveSeries) {
      const name = names.get(accepted.get(s.connect_request_id)!);
      if (!name) continue;
      const x = byId.get(s.id);
      const def: SederSeries = {
        zone: s.zone, weekday: s.weekday, startLocal: s.start_local.slice(0, 5), minutes: s.minutes,
        startsOn: s.starts_on, pausedUntil: s.paused_until, skipped: x?.skipped, moved: x?.moved,
      };
      // Start a day back so a move into this week from an earlier date is seen.
      for (const o of occurrences(def, localDate(nowMs - 86_400_000, s.zone), 4)) {
        const start = Date.parse(o.startUtc);
        if (start >= nowMs && start <= nowMs + WEEK_MS) {
          upcoming.push({ kind: "upcoming", key: `x:${s.id}:${o.localDate}`, requestId: s.connect_request_id, name, at: o.startUtc });
        }
      }
    }
  }
  // A one-off session at the same instant as a series occurrence is one session.
  const seen = new Set<string>();
  const unique = upcoming
    .sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!))
    .filter((u) => (seen.has(`${u.requestId}|${Date.parse(u.at!)}`) ? false : (seen.add(`${u.requestId}|${Date.parse(u.at!)}`), true)));

  return { status: "ok", needs, upcoming: unique };
}

/** Where a row leads. Anchors exist on the Requests and match pages. */
export function notificationHref(item: Pick<NotificationItem, "kind" | "requestId">): string {
  switch (item.kind) {
    case "request": return "/requests#requests-incoming";
    case "message": return `/matches/${item.requestId}#messages`;
    default: return `/matches/${item.requestId}#sessions`;
  }
}
