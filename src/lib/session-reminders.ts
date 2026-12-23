/**
 * Session reminders: the decision of WHETHER one is due, as a pure function.
 *
 * Nothing here sends anything. The caller supplies the facts; this returns
 * what would happen and why, so the dry run can count decisions without a
 * single message leaving. Every "no" carries a reason so the dry run can
 * show which safeguard did the work.
 *
 * Safeguards (Zalman, 22 Dec 2026): opt-in only; existing opt-outs win;
 * texts never between 21:00 and 08:00 in the member's zone; nothing on
 * Shabbos, yom tov or fast days; one reminder per person, occurrence and
 * lead, ever; six texts a day is an absolute ceiling; a reminder is never
 * sent late.
 */
export type ReminderLead = "24h" | "1h";
export type ReminderChannel = "email" | "sms";

export type ReminderSkip =
  | "not_opted_in" | "no_zone" | "not_due" | "too_late" | "already_handled"
  | "calendar_restricted" | "calendar_unknown" | "quiet_hours"
  | "daily_cap" | "no_channel" | "not_confirmed";

export interface ReminderFacts {
  now: Date;
  /** Start of the confirmed session or seder occurrence. */
  startsAt: Date;
  confirmed: boolean;
  optedIn: boolean;
  /** Member's saved IANA zone; null when never saved. */
  zone: string | null;
  /** notification_preferences.channel */
  channel: "email" | "sms" | "both";
  activityEmails: boolean;
  smsAllowed: boolean; // US/Canada, consented, no STOP
  /** Keys such as "<user>:<occurrence>:24h" already sent or recorded. */
  handled: ReadonlySet<string>;
  keyPrefix: string;
  smsSentToday: number;
  calendarGate: (now: Date, zone: string) => "allowed" | "restricted" | "unknown";
}

export interface ReminderDecision {
  lead: ReminderLead;
  key: string;
  send: ReminderChannel[];
  skip: ReminderSkip | null;
}

export const SMS_DAILY_CEILING = 6;
const LEADS: Record<ReminderLead, { ms: number; windowMs: number }> = {
  "24h": { ms: 24 * 3600_000, windowMs: 3 * 3600_000 },
  "1h": { ms: 3600_000, windowMs: 20 * 60_000 },
};

export function localHour(now: Date, zone: string): number {
  return Number(new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23", hour: "numeric",
  }).format(now));
}

export function inQuietHours(now: Date, zone: string): boolean {
  const h = localHour(now, zone);
  return h >= 21 || h < 8;
}

export function planReminder(f: ReminderFacts, lead: ReminderLead): ReminderDecision {
  const key = `${f.keyPrefix}:${lead}`;
  const out = (skip: ReminderSkip, send: ReminderChannel[] = []): ReminderDecision =>
    ({ lead, key, send, skip: send.length ? null : skip });

  if (!f.confirmed) return out("not_confirmed");
  if (!f.optedIn) return out("not_opted_in");
  if (!f.zone) return out("no_zone");
  if (f.handled.has(key)) return out("already_handled");

  const { ms, windowMs } = LEADS[lead];
  const untilStart = f.startsAt.getTime() - f.now.getTime();
  if (untilStart > ms) return out("not_due");
  // Never late: past the window the reminder is dropped, not sent stale.
  if (untilStart < ms - windowMs || untilStart <= 0) return out("too_late");

  const gate = f.calendarGate(f.now, f.zone);
  if (gate === "restricted") return out("calendar_restricted");
  if (gate === "unknown") return out("calendar_unknown");

  const send: ReminderChannel[] = [];
  if (f.activityEmails && (f.channel === "email" || f.channel === "both")) send.push("email");
  let smsBlock: ReminderSkip | null = null;
  if (f.smsAllowed && (f.channel === "sms" || f.channel === "both")) {
    if (inQuietHours(f.now, f.zone)) smsBlock = "quiet_hours";
    else if (f.smsSentToday >= SMS_DAILY_CEILING) smsBlock = "daily_cap";
    else send.push("sms");
  }
  if (send.length === 0) return out(smsBlock ?? "no_channel");
  return { lead, key, send, skip: null };
}

/**
 * Continuity nudges: a single warm check-in, never an action.
 *
 * Two kinds only. "first": a new connection with no session and no message
 * after 7 days. "quiet": a weekly seder with no occurrence for 21 days.
 * Each connection gets each kind at most once, ever, by key. A nudge never
 * pauses, ends or changes anything: the decision carries a channel list and
 * nothing else, because pairs may learn together outside the platform.
 * Email only; no texts. Opt-in switch, activity-email consent and the
 * member-day calendar gate all apply, and there is no quiet-hours override.
 */
export type NudgeKind = "first" | "quiet";
export type NudgeSkip =
  | "not_opted_in" | "no_zone" | "no_email_consent" | "too_soon" | "has_activity"
  | "already_sent" | "calendar_restricted" | "calendar_unknown" | "pair_inactive";

export interface NudgeFacts {
  kind: NudgeKind;
  now: Date;
  connectedAt: Date;
  /** Latest session, seder occurrence or message by either member; null if none. */
  lastActivityAt: Date | null;
  bothActive: boolean; // neither blocked, suspended, deactivated or deleted
  optedIn: boolean;
  activityEmails: boolean;
  zone: string | null;
  handled: ReadonlySet<string>;
  connectionId: string;
  calendarGate: (now: Date, zone: string) => "allowed" | "restricted" | "unknown";
}

export interface NudgeDecision {
  key: string;
  send: ReminderChannel[];
  skip: NudgeSkip | null;
}

const DAY = 86_400_000;
export const NUDGE_AFTER_DAYS: Record<NudgeKind, number> = { first: 7, quiet: 21 };

export function planNudge(f: NudgeFacts): NudgeDecision {
  const key = `nudge:${f.kind}:${f.connectionId}`;
  const no = (skip: NudgeSkip): NudgeDecision => ({ key, send: [], skip });
  if (!f.bothActive) return no("pair_inactive");
  if (!f.optedIn) return no("not_opted_in");
  if (!f.activityEmails) return no("no_email_consent");
  if (!f.zone) return no("no_zone");
  if (f.handled.has(key)) return no("already_sent");
  const since = f.kind === "first" ? f.connectedAt : (f.lastActivityAt ?? f.connectedAt);
  if (f.kind === "first" && f.lastActivityAt) return no("has_activity");
  if (f.now.getTime() - since.getTime() < NUDGE_AFTER_DAYS[f.kind] * DAY) {
    return no(f.kind === "quiet" && f.lastActivityAt ? "has_activity" : "too_soon");
  }
  const gate = f.calendarGate(f.now, f.zone);
  if (gate === "restricted") return no("calendar_restricted");
  if (gate === "unknown") return no("calendar_unknown");
  return { key, send: ["email"], skip: null };
}
