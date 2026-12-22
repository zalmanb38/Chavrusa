import type { SupabaseClient } from "@supabase/supabase-js";
import { occurrences, type SederSeries } from "@/lib/recurring-seder";

/**
 * In-app notifications are DERIVED, never stored: every item is a live
 * reading of rows the member can already see under existing RLS, so a
 * count cannot drift from the facts it summarises and nothing here needs
 * a table of its own. (Accepted/declined history needs a "seen" marker and
 * is specified separately, review-only.)
 *
 * RLS alone is NOT enough here: an admin can read other members' reported
 * conversations and every connect request. So every read starts from the
 * viewer's OWN accepted connections (or own pending requests), written into
 * the query itself, and requires both profiles to be visible (`!inner`).
 * The bell count and the page list come from one derivation, so they can
 * never disagree. Nothing here uses a privileged client.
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

/**
 * Header numbers. Each is null when ITS OWN reads failed: the Requests badge
 * (unread messages) depends only on the conversations read, so a failed
 * session read no longer blanks it, and a failed read is never shown as 0.
 */
export interface NeedsCountResult {
  count: number | null;
  unreadMessages: number | null;
}

const WEEK_MS = 7 * 86_400_000;
const MAX_ROWS = 200;
// A seder may be moved up to four days from its usual date; look back past that.
const LOOKBACK_MS = 6 * 86_400_000;
// A one-off session has no stored length; keep it listed for an hour after its start so a late member can still find it.
const IN_PROGRESS_MS = 60 * 60_000;

type Client = Pick<SupabaseClient, "from">;
type Person = { id: string; name: string };
interface Conn {
  id: string;
  requester_id: string;
  recipient_id: string;
  requester: Person | null;
  recipient: Person | null;
}
interface ConnRow extends Conn { messages?: { count: number }[] }
interface SessionRow {
  id: string; connect_request_id: string; scheduled_at: string; proposed_by: string; status: string;
  updated_at?: string; connection: Conn | null;
}
interface SeriesRow {
  id: string; connect_request_id: string; zone: string; weekday: number; start_local: string;
  minutes: number; starts_on: string; paused_until: string | null; connection: Conn | null;
}
interface SuggestionRow { id: string; connect_request_id: string; moved_start_at: string | null; created_at: string; connection: Conn | null }
interface PendingRow { id: string; created_at: string; requester_id: string; requester: Person | null }

/** The other member of a connection the viewer belongs to; null if the viewer does not belong or the other is hidden. */
function otherOf(conn: Conn | null, me: string): Person | null {
  if (!conn) return null;
  if (conn.requester_id === me) return conn.recipient;
  if (conn.recipient_id === me) return conn.requester;
  return null;
}

const CONN_EMBED = "id, requester_id, recipient_id, requester:requester_id!inner(id, name), recipient:recipient_id!inner(id, name)";
const mine = (me: string) => `requester_id.eq.${me},recipient_id.eq.${me}`;

/** Postgres/PostgREST codes for "this table does not exist here". */
function tableMissing(error: { code?: string } | null): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

function logFailure(where: string, error: { code?: string } | null) {
  // Code only: no member data in logs.
  console.error(`notifications: ${where} failed`, error?.code ?? "unknown");
}

interface Raw {
  conns: ConnRow[] | null;
  pending: PendingRow[] | null;
  proposed: SessionRow[] | null;
  /** Weekly-seder times waiting for the viewer's answer. */
  suggested: SuggestionRow[] | null;
  blocked: Set<string> | null;
}

async function readCore(supabase: Client, me: string, nowMs: number): Promise<Raw> {
  const [conns, pending, proposed, suggested, blocks] = await Promise.all([
    // Unread counts ride on the connection rows: exact per conversation, no row cap on messages.
    supabase.from("connect_requests")
      .select(`${CONN_EMBED}, messages(count)`)
      .eq("status", "accepted").or(mine(me))
      .neq("messages.sender_id", me).is("messages.read_at", null)
      .order("created_at", { ascending: false }).limit(MAX_ROWS),
    supabase.from("connect_requests")
      .select("id, created_at, requester_id, requester:requester_id!inner(id, name)")
      .eq("recipient_id", me).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(MAX_ROWS),
    supabase.from("study_sessions")
      .select(`id, connect_request_id, scheduled_at, proposed_by, status, updated_at, connection:connect_request_id!inner(${CONN_EMBED})`)
      .eq("status", "proposed").neq("proposed_by", me).gte("scheduled_at", new Date(nowMs).toISOString())
      .eq("connection.status", "accepted").or(mine(me), { referencedTable: "connection" })
      .order("scheduled_at").limit(MAX_ROWS),
    supabase.from("recurring_seder_suggestions")
      .select(`id, connect_request_id, moved_start_at, created_at, connection:connect_request_id!inner(${CONN_EMBED})`)
      .neq("suggested_by", me)
      // The weekly time, or a week that has not gone by.
      .or(`local_date.is.null,local_date.gte.${new Date(nowMs).toISOString().slice(0, 10)}`)
      .eq("connection.status", "accepted").or(mine(me), { referencedTable: "connection" })
      .order("created_at").limit(MAX_ROWS),
    supabase.from("blocks").select("blocked_id").eq("blocker_id", me).limit(MAX_ROWS),
  ]);
  if (conns.error) logFailure("connections", conns.error);
  if (pending.error) logFailure("requests", pending.error);
  if (proposed.error) logFailure("sessions", proposed.error);
  // Absent before migration 0079: then there is nothing to answer. Some API versions report
  // the missing table as a missing relationship (PGRST200), because the read joins to the connection.
  const noSuggestions = tableMissing(suggested.error) || suggested.error?.code === "PGRST200";
  if (suggested.error && !noSuggestions) logFailure("seder suggestions", suggested.error);
  if (blocks.error) logFailure("blocks", blocks.error);
  return {
    conns: conns.error ? null : ((conns.data ?? []) as unknown as ConnRow[]),
    pending: pending.error ? null : ((pending.data ?? []) as unknown as PendingRow[]),
    proposed: proposed.error ? null : ((proposed.data ?? []) as unknown as SessionRow[]),
    suggested: noSuggestions ? [] : suggested.error ? null : ((suggested.data ?? []) as unknown as SuggestionRow[]),
    // Unknown blocks must not silently show blocked people.
    blocked: blocks.error ? null : new Set(((blocks.data ?? []) as { blocked_id: string }[]).map((b) => b.blocked_id)),
  };
}

function isFresh(iso: string | undefined, nowMs: number): boolean {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) && nowMs - t >= 0 && nowMs - t < 86_400_000;
}

function unreadOf(c: ConnRow): number {
  return c.messages?.[0]?.count ?? 0;
}

/** The single rule for "needs your attention": used by the bell AND the page. */
function deriveNeeds(raw: Raw, me: string, nowMs: number): NotificationItem[] | null {
  if (!raw.conns || !raw.pending || !raw.proposed || !raw.suggested || !raw.blocked) return null;
  const needs: NotificationItem[] = [];
  for (const r of raw.pending) {
    if (!r.requester || raw.blocked.has(r.requester_id)) continue;
    needs.push({ kind: "request", key: `r:${r.id}`, requestId: r.id, name: r.requester.name, at: r.created_at, fresh: isFresh(r.created_at, nowMs) });
  }
  for (const c of raw.conns) {
    const other = otherOf(c, me);
    const count = unreadOf(c);
    if (other && count > 0) needs.push({ kind: "message", key: `m:${c.id}`, requestId: c.id, name: other.name, count });
  }
  for (const s of raw.proposed) {
    const other = otherOf(s.connection, me);
    if (other) needs.push({ kind: "session", key: `s:${s.id}`, requestId: s.connect_request_id, name: other.name, at: s.scheduled_at, fresh: isFresh(s.updated_at, nowMs) });
  }
  for (const s of raw.suggested) {
    const other = otherOf(s.connection, me);
    if (!other || raw.blocked.has(other.id) || (s.moved_start_at && Date.parse(s.moved_start_at) <= nowMs)) continue;
    needs.push({ kind: "session", key: `w:${s.id}`, requestId: s.connect_request_id, name: other.name, at: s.moved_start_at ?? undefined, fresh: isFresh(s.created_at, nowMs) });
  }
  return needs;
}

/**
 * The header numbers. "null" means that number could not be read; it is
 * never reported as 0. The Requests badge total is exact (counted by the
 * database per conversation, no row cap).
 */
export async function loadNeedsCount(supabase: Client, userId: string, nowMs = Date.now()): Promise<NeedsCountResult> {
  const raw = await readCore(supabase, userId, nowMs);
  const needs = deriveNeeds(raw, userId, nowMs);
  return {
    count: needs ? needs.length : null,
    unreadMessages: raw.conns ? raw.conns.reduce((n, c) => n + (otherOf(c, userId) ? unreadOf(c) : 0), 0) : null,
  };
}

function localDate(ms: number, zone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

/** Full lists for the /notifications page. */
export async function loadNotifications(supabase: Client, userId: string, nowMs = Date.now()): Promise<NotificationsResult> {
  const nowIso = new Date(nowMs).toISOString();
  const weekIso = new Date(nowMs + WEEK_MS).toISOString();

  const [raw, confirmed, series] = await Promise.all([
    readCore(supabase, userId, nowMs),
    supabase.from("study_sessions")
      .select(`id, connect_request_id, scheduled_at, proposed_by, status, connection:connect_request_id!inner(${CONN_EMBED})`)
      .eq("status", "confirmed").gte("scheduled_at", new Date(nowMs - IN_PROGRESS_MS).toISOString()).lte("scheduled_at", weekIso)
      .eq("connection.status", "accepted").or(mine(userId), { referencedTable: "connection" })
      .order("scheduled_at").limit(MAX_ROWS),
    supabase.from("recurring_sedarim")
      .select(`id, connect_request_id, zone, weekday, start_local, minutes, starts_on, paused_until, connection:connect_request_id!inner(${CONN_EMBED})`)
      .is("ends_on", null).eq("connection.status", "accepted").or(mine(userId), { referencedTable: "connection" }).limit(MAX_ROWS),
  ]);
  const needs = deriveNeeds(raw, userId, nowMs);
  if (!needs) return { status: "unavailable" };
  if (confirmed.error) { logFailure("confirmed sessions", confirmed.error); return { status: "unavailable" }; }
  // Recurring tables may be absent in some environments: only that exact condition means "no series".
  const seriesMissing = tableMissing(series.error);
  if (series.error && !seriesMissing) { logFailure("recurring sessions", series.error); return { status: "unavailable" }; }

  const upcoming: NotificationItem[] = [];
  for (const s of (confirmed.data ?? []) as unknown as SessionRow[]) {
    const other = otherOf(s.connection, userId);
    if (other && !raw.blocked!.has(other.id)) upcoming.push({ kind: "upcoming", key: `u:${s.id}`, requestId: s.connect_request_id, name: other.name, at: s.scheduled_at });
  }

  const liveSeries = seriesMissing ? [] : ((series.data ?? []) as unknown as SeriesRow[]).filter((s) => { const o = otherOf(s.connection, userId); return !!o && !raw.blocked!.has(o.id); });
  if (liveSeries.length) {
    const { data: exc, error } = await supabase.from("recurring_seder_exceptions").select("series_id, local_date, kind, moved_start_at").in("series_id", liveSeries.map((s) => s.id));
    if (error) { logFailure("seder exceptions", error); return { status: "unavailable" }; }
    const byId = new Map<string, { skipped: string[]; moved: Record<string, string> }>();
    for (const e of (exc ?? []) as { series_id: string; local_date: string; kind: string; moved_start_at: string | null }[]) {
      const x = byId.get(e.series_id) ?? { skipped: [], moved: {} };
      if (e.kind === "skip") x.skipped.push(e.local_date);
      else if (e.moved_start_at) x.moved[e.local_date] = e.moved_start_at;
      byId.set(e.series_id, x);
    }
    for (const s of liveSeries) {
      const name = otherOf(s.connection, userId)!.name;
      const x = byId.get(s.id);
      const def: SederSeries = {
        zone: s.zone, weekday: s.weekday, startLocal: s.start_local.slice(0, 5), minutes: s.minutes,
        startsOn: s.starts_on, pausedUntil: s.paused_until, skipped: x?.skipped, moved: x?.moved,
      };
      // Start well before today so a seder moved forward from an earlier usual date is still seen.
      for (const o of occurrences(def, localDate(nowMs - LOOKBACK_MS, s.zone), 4)) {
        const start = Date.parse(o.startUtc);
        // Still listed while it is running (until its own end).
        if (Date.parse(o.endUtc) >= nowMs && start <= nowMs + WEEK_MS) {
          upcoming.push({ kind: "upcoming", key: `x:${s.id}:${o.localDate}`, requestId: s.connect_request_id, name, at: o.startUtc });
        }
      }
    }
  }
  // A one-off session at the same instant as a series occurrence is one session.
  const seen = new Set<string>();
  const unique = upcoming
    .sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!))
    .filter((u) => { const k = `${u.requestId}|${Date.parse(u.at!)}`; if (seen.has(k)) return false; seen.add(k); return true; });

  return { status: "ok", needs, upcoming: unique };
}

/** Where a row leads. Anchors: #request-<id> (PR #189; until it merges the link still opens the Requests page), #sessions and #messages on the match page. */
export function notificationHref(item: Pick<NotificationItem, "kind" | "requestId">): string {
  switch (item.kind) {
    case "request": return `/requests#request-${item.requestId}`;
    case "message": return `/matches/${item.requestId}#messages`;
    default: return `/matches/${item.requestId}#sessions`;
  }
}
