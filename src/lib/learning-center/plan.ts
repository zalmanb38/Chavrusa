// My Plans: the rules that do not need a database (LC-PLAN-01). Pure, dependency-free and shared by the pages, the API
// and the tests. The database (migration 0089) re-checks the same limits and is the last line of defence.
//
// Data contract (the AI plan helper plugs into this same shape; a draft is only ever a PlanInput the member reviews and saves):
//   PlanInput { title, subject, level, language, format, sessionsPerWeek, minutesPerSession, goal, startDate, items: [{ key, note? }] }
// Items are Library keys (work:, resource:, pathway:, ref:) the server has resolved against the catalogue. The weekly schedule
// is computed here from the order, the sessions a week and the start date; it is never stored.

import { epochDayOfCivil } from "../today-learning/own/hebrew-calendar";
import { isYomTov } from "../today-learning/own/torah-reading";
import { KEY_PATTERN } from "./item-key";
import { MAX_NOTE_LENGTH } from "./shelf";

export const PLAN_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type PlanLevel = (typeof PLAN_LEVELS)[number];
export const PLAN_FORMATS = ["mixed", "read", "listen", "watch"] as const;
export type PlanFormat = (typeof PLAN_FORMATS)[number];
export const PLAN_LANGUAGES = ["en", "he", "yi", "fr", "es"] as const;
export const PLAN_STATUSES = ["active", "paused", "archived"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/** Kept equal to migration 0089. */
export const MAX_PLANS = 12;
export const MAX_PLAN_ITEMS = 60;
export const MAX_TITLE = 80;
export const MAX_GOAL = 200;
export const SESSIONS_RANGE = [1, 14] as const;
export const MINUTES_RANGE = [5, 240] as const;

export interface PlanItemInput { id?: string; key: string; note?: string }

export interface PlanInput {
  title: string;
  subject: string;
  level: PlanLevel;
  language: string;
  format: PlanFormat;
  sessionsPerWeek: number;
  minutesPerSession: number;
  goal: string;
  startDate: string;
  status?: PlanStatus;
  items: PlanItemInput[];
}

export interface PlanRow {
  id: string;
  title: string;
  subject: string;
  level: PlanLevel;
  language: string;
  format: PlanFormat;
  sessions_per_week: number;
  minutes_per_session: number;
  goal: string;
  start_date: string;
  status: PlanStatus;
  updated_at: string;
}

export interface PlanItemRow { id: string; plan_id: string; position: number; item_key: string; note: string; done_at: string | null }

export type PlanResult = { ok: true; value: PlanInput } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL = /[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]/;

const isInt = (v: unknown, [lo, hi]: readonly [number, number]): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

/** A real calendar date in YYYY-MM-DD form within 2020 to 2100. */
export function isPlanDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y >= 2020 && y <= 2100;
}

const text = (v: unknown, max: number, min = 0): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s.length >= min && s.length <= max && !CONTROL.test(s) ? s : null;
};

/** Checks a plan the browser sent. Trims text, drops nothing silently: anything unexpected is an error. */
export function validatePlanInput(input: unknown): PlanResult {
  const o = (input && typeof input === "object" ? input : null) as Record<string, unknown> | null;
  if (!o) return { ok: false, error: "bad_request" };
  const title = text(o.title, MAX_TITLE, 1);
  if (title === null) return { ok: false, error: "bad_title" };
  const goal = text(o.goal ?? "", MAX_GOAL);
  const subject = text(o.subject ?? "", 40);
  if (goal === null || subject === null) return { ok: false, error: "bad_request" };
  const level = o.level ?? "beginner";
  const format = o.format ?? "mixed";
  const language = o.language ?? "en";
  if (!PLAN_LEVELS.includes(level as PlanLevel) || !PLAN_FORMATS.includes(format as PlanFormat) || typeof language !== "string" || !/^[a-z]{2,3}$/.test(language)) {
    return { ok: false, error: "bad_request" };
  }
  if (!isInt(o.sessionsPerWeek, SESSIONS_RANGE) || !isInt(o.minutesPerSession, MINUTES_RANGE)) return { ok: false, error: "bad_cadence" };
  if (!isPlanDate(o.startDate)) return { ok: false, error: "bad_date" };
  const status = o.status ?? "active";
  if (!PLAN_STATUSES.includes(status as PlanStatus)) return { ok: false, error: "bad_status" };
  if (!Array.isArray(o.items) || o.items.length > MAX_PLAN_ITEMS) return { ok: false, error: o.items instanceof Array ? "plan_full" : "bad_items" };
  const items: PlanItemInput[] = [];
  const ids = new Set<string>();
  for (const raw of o.items) {
    const it = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
    if (!it || typeof it.key !== "string" || !KEY_PATTERN.test(it.key)) return { ok: false, error: "bad_key" };
    const note = it.note === undefined ? "" : typeof it.note === "string" ? it.note : null;
    if (note === null || note.length > MAX_NOTE_LENGTH || CONTROL.test(note)) return { ok: false, error: "bad_note" };
    const item: PlanItemInput = { key: it.key, ...(note ? { note } : {}) };
    if (it.id !== undefined && it.id !== null) {
      if (typeof it.id !== "string" || !UUID.test(it.id) || ids.has(it.id)) return { ok: false, error: "bad_items" };
      ids.add(it.id);
      item.id = it.id;
    }
    items.push(item);
  }
  return {
    ok: true,
    value: { title, subject, level: level as PlanLevel, language, format: format as PlanFormat, sessionsPerWeek: o.sessionsPerWeek, minutesPerSession: o.minutesPerSession, goal, startDate: o.startDate, status: status as PlanStatus, items },
  };
}

const DAY = 86400000;
const toDate = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const toIso = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * The date of each task, in order. Learning here is on a phone or computer, so nothing is ever dated on Shabbos or Yom Tov
 * (`israel` picks one or two days of Yom Tov). Tasks fill the week's sessions in turn, spread evenly over the permitted days of
 * the seven starting at the start date (3 a week from a Sunday falls on Sunday, Tuesday and Thursday). Pure arithmetic, so
 * reordering, adding or removing a task simply re-dates the ones after it.
 */
export function scheduleDates(startDate: string, sessionsPerWeek: number, count: number, israel = false): string[] {
  const start = toDate(startDate);
  const permitted = (t: number) => new Date(t).getUTCDay() !== 6 && !isYomTov(epochDayOfCivil(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() + 1, new Date(t).getUTCDate()), israel);
  const out: string[] = [];
  for (let week = 0; out.length < count; week++) {
    // Never empty: no seven days are all Shabbos and Yom Tov.
    const days = Array.from({ length: 7 }, (_, d) => start + (week * 7 + d) * DAY).filter(permitted);
    for (let slot = 0; slot < sessionsPerWeek && out.length < count; slot++) {
      out.push(toIso(days[Math.floor((slot * days.length) / sessionsPerWeek)]));
    }
  }
  return out;
}

export interface PlanTask extends PlanItemRow { date: string; week: number }

/** The tasks of a plan, in order, each with its date and 1-based week. */
export function planTasks(plan: Pick<PlanRow, "start_date" | "sessions_per_week">, items: readonly PlanItemRow[], israel = false): PlanTask[] {
  const sorted = [...items].sort((a, b) => a.position - b.position);
  const dates = scheduleDates(plan.start_date, plan.sessions_per_week, sorted.length, israel);
  return sorted.map((it, i) => ({ ...it, date: dates[i], week: Math.floor(i / plan.sessions_per_week) + 1 }));
}

/** The first task not yet done: where to resume. Null when every task is done (or there are none). */
export function nextTask(tasks: readonly PlanTask[]): PlanTask | null {
  return tasks.find((t) => t.done_at === null) ?? null;
}

export function planProgress(tasks: readonly PlanTask[]): { done: number; total: number; percent: number } {
  const done = tasks.filter((t) => t.done_at !== null).length;
  return { done, total: tasks.length, percent: tasks.length === 0 ? 0 : Math.round((done / tasks.length) * 100) };
}

/** The weeks of a plan with the tasks falling in each, for the weekly view. */
export function groupByWeek(tasks: readonly PlanTask[]): { week: number; tasks: PlanTask[] }[] {
  const out: { week: number; tasks: PlanTask[] }[] = [];
  for (const t of tasks) {
    const last = out[out.length - 1];
    if (last && last.week === t.week) last.tasks.push(t);
    else out.push({ week: t.week, tasks: [t] });
  }
  return out;
}

/** Weekly minutes the plan asks for. */
export const weeklyMinutes = (p: Pick<PlanRow, "sessions_per_week" | "minutes_per_session">): number => p.sessions_per_week * p.minutes_per_session;

/** Moves one task up or down; the list is returned unchanged at the ends. */
export function moveItem<T>(list: readonly T[], from: number, by: -1 | 1): T[] {
  const to = from + by;
  if (from < 0 || from >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
