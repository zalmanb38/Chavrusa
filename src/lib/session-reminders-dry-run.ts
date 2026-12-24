import type { SupabaseClient } from "@supabase/supabase-js";
import { occurrences, type SederSeries } from "@/lib/recurring-seder";
import { memberDayGate } from "@/lib/scheduled-mail-calendar";
import { planReminder, type ReminderLead } from "@/lib/session-reminders";

/**
 * Counts-only dry run. Reads who WOULD be reminded in the next 26 hours
 * and records the decision; sends nothing and returns only totals, never
 * a name, address or id. Emails only: texts are treated as not allowed
 * here because the activation plan starts with email.
 */
const HORIZON_MS = 26 * 3600_000;
const LEADS: ReminderLead[] = ["24h", "1h"];
const PREF_LIMIT = 5000;
const OCC_LIMIT = 2000;

interface Occ { id: string; connectionId: string; startsAt: Date }
interface Conn { requester_id: string; recipient_id: string; status: string }

export interface DryRunResult {
  considered: number;
  wouldSend: number;
  bySkip: Record<string, number>;
  recorded: boolean;
  /** A query hit its row limit, so counts may be low. */
  truncated: boolean;
}

export async function runReminderDryRun(admin: SupabaseClient, now = new Date()): Promise<DryRunResult> {
  const result: DryRunResult = { considered: 0, wouldSend: 0, bySkip: {}, recorded: false, truncated: false };
  const bump = (k: string) => { result.bySkip[k] = (result.bySkip[k] ?? 0) + 1; };

  // Only opted-in members matter: the cheap first filter that keeps this light.
  const { data: prefs, error: pe } = await admin
    .from("notification_preferences")
    .select("id, channel, activity_emails, reminder_time_zone")
    .eq("session_reminders", true).limit(PREF_LIMIT);
  if (pe || !prefs?.length) return result;
  if (prefs.length >= PREF_LIMIT) result.truncated = true;
  const prefById = new Map(prefs.map((p) => [p.id as string, p]));
  const optedIds = [...prefById.keys()];

  const until = new Date(now.getTime() + HORIZON_MS).toISOString();
  const occs: Occ[] = [];

  const sessions = await admin.from("study_sessions")
    .select("id, connect_request_id, scheduled_at")
    .eq("status", "confirmed").gte("scheduled_at", now.toISOString()).lte("scheduled_at", until).limit(OCC_LIMIT);
  if ((sessions.data?.length ?? 0) >= OCC_LIMIT) result.truncated = true;
  for (const s of sessions.data ?? []) {
    occs.push({ id: `s:${s.id}`, connectionId: s.connect_request_id, startsAt: new Date(s.scheduled_at) });
  }

  const series = await admin.from("recurring_sedarim")
    .select("id, connect_request_id, zone, weekday, start_local, minutes, starts_on, paused_until")
    .is("ends_on", null).limit(OCC_LIMIT);
  const seriesRows = series.data ?? [];
  if (seriesRows.length >= OCC_LIMIT) result.truncated = true;
  const exc = seriesRows.length
    ? await admin.from("recurring_seder_exceptions")
        .select("series_id, local_date, kind, moved_start_at").in("series_id", seriesRows.map((s) => s.id))
    : { data: [] as { series_id: string; local_date: string; kind: string; moved_start_at: string | null }[] };
  for (const s of seriesRows) {
    const skipped: string[] = [];
    const moved: Record<string, string> = {};
    for (const e of exc.data ?? []) {
      if (e.series_id !== s.id) continue;
      if (e.kind === "skip") skipped.push(e.local_date);
      else if (e.moved_start_at) moved[e.local_date] = e.moved_start_at;
    }
    const def: SederSeries = {
      zone: s.zone, weekday: s.weekday, startLocal: String(s.start_local).slice(0, 5),
      minutes: s.minutes, startsOn: s.starts_on, pausedUntil: s.paused_until, skipped, moved,
    };
    const from = new Intl.DateTimeFormat("en-CA", { timeZone: s.zone, year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date(now.getTime() - 24 * 3600_000));
    for (const o of occurrences(def, from, 4)) {
      const t = Date.parse(o.startUtc);
      if (t >= now.getTime() && t <= now.getTime() + HORIZON_MS) {
        occs.push({ id: `x:${s.id}:${o.localDate}`, connectionId: s.connect_request_id, startsAt: new Date(t) });
      }
    }
  }
  if (!occs.length) return result;

  const { data: conns } = await admin.from("connect_requests")
    .select("id, requester_id, recipient_id, status").in("id", [...new Set(occs.map((o) => o.connectionId))]);
  const connById = new Map((conns ?? []).map((c) => [c.id as string, c as Conn & { id: string }]));

  // Honest counts: suspended, deactivated and blocked members are never reminded.
  const people = [...new Set((conns ?? []).flatMap((c) => [c.requester_id as string, c.recipient_id as string]))];
  const profs = people.length
    ? await admin.from("profiles").select("id, suspended, is_active").in("id", people)
    : { data: [] as { id: string; suspended: boolean; is_active: boolean }[] };
  const inactive = new Set((profs.data ?? []).filter((x) => x.suspended || x.is_active === false).map((x) => x.id));
  const blk = people.length
    ? await admin.from("blocks").select("blocker_id, blocked_id").in("blocker_id", people)
    : { data: [] as { blocker_id: string; blocked_id: string }[] };
  const blocked = new Set((blk.data ?? []).flatMap((b) => [`${b.blocker_id}|${b.blocked_id}`, `${b.blocked_id}|${b.blocker_id}`]));

  const rows: Record<string, unknown>[] = [];
  for (const o of occs) {
    const c = connById.get(o.connectionId);
    if (!c || c.status !== "accepted") continue;
    if (inactive.has(c.requester_id) || inactive.has(c.recipient_id)) { bump("pair_inactive"); result.considered++; continue; }
    if (blocked.has(`${c.requester_id}|${c.recipient_id}`)) { bump("pair_inactive"); result.considered++; continue; }
    for (const userId of [c.requester_id, c.recipient_id]) {
      const p = prefById.get(userId);
      if (!p || !optedIds.includes(userId)) continue;
      for (const lead of LEADS) {
        let d;
        try { d = planReminder({
          now, startsAt: o.startsAt, confirmed: true, optedIn: true,
          zone: (p.reminder_time_zone as string | null) ?? null,
          channel: p.channel, activityEmails: p.activity_emails !== false, smsAllowed: false,
          handled: new Set(), keyPrefix: `${userId}:${o.id}@${Math.floor(o.startsAt.getTime() / 60000)}`, smsSentToday: 0, calendarGate: memberDayGate,
        }, lead); } catch { bump("bad_zone"); result.considered++; continue; }
        if (d.skip === "not_due" || d.skip === "too_late") continue;
        result.considered++;
        if (d.skip) bump(d.skip);
        else result.wouldSend++;
        rows.push({
          key: `dry:${d.key}`, user_id: userId, occurrence_at: o.startsAt.toISOString(), lead,
          mode: "dry_run", channels: d.send, skip_reason: d.skip,
        });
      }
    }
  }
  if (rows.length) {
    const { error } = await admin.from("session_reminder_log").upsert(rows, { onConflict: "key", ignoreDuplicates: true });
    result.recorded = !error;
  }
  return result;
}
