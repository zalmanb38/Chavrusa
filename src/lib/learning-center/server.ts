// Server-side helpers for My Learning Center: the API guard, the member's own
// reads, and the Library-side context. Nothing here reads another member's
// learning data; row-level security (migration 0064) would refuse it anyway.

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadLibrary } from "@/lib/library/data";
import { learningCenterEnabled } from "./flag";
import { sameOrigin } from "./request-guard";
import type { ShelfRow } from "./shelf";
import type { PlanItemRow, PlanRow } from "./plan";
import { DEFAULT_PROGRAM_PREFS, programPrefsFromRow, type ProgramPrefs } from "./programs";
import { DEFAULT_SETTINGS, type LearningSettings } from "./settings";

export const SHELF_COLUMNS = "id, item_key, kind, status, note, created_at, updated_at";

export { isUuid, readJson, sameOrigin } from "./request-guard";

/** Every Learning API answer, success or error, is private to the caller and never stored by a browser or shared cache. */
export const noStore = { "Cache-Control": "private, no-store" } as const;

export type ApiContext =
  | { ok: true; supabase: SupabaseClient; user: User }
  | { ok: false; response: NextResponse };

/**
 * The guard every Learning API route goes through. `ownerRights` marks the two routes that are a member's own data rights
 * (download and delete-all): they stay available while the feature is switched off, so a member can always take or erase
 * what they saved. Everything that creates or changes data requires the feature flag (and, in the database, the gate).
 */
export async function learningApi(request: Request, mutating: boolean, opts: { ownerRights?: boolean } = {}): Promise<ApiContext> {
  if (!learningCenterEnabled() && !opts.ownerRights) {
    return { ok: false, response: NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore }) };
  }
  if (mutating && !sameOrigin(request)) {
    return { ok: false, response: NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore }) };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, response: NextResponse.json({ error: "unauthenticated" }, { status: 401, headers: noStore }) };
  }
  return { ok: true, supabase, user };
}

/** A database read or write failed. Carries only a fixed code (never message text, which could echo a member's own content). */
export class LearningDataError extends Error {
  constructor(public readonly code: string) {
    super("learning_data_error");
  }
}

/** Log a failure without anything the member wrote: the operation name and the database error code only. */
export function logFailure(operation: string, error: { code?: string } | null | undefined): void {
  console.error(`learning: ${operation} failed`, error?.code ?? "unknown");
}

/** Map a database function error to a safe HTTP answer. The codes are the fixed ones raised by migration 0064. */
export function rpcFailure(operation: string, error: { code?: string; message?: string }): NextResponse {
  const m = error.message ?? "";
  // Before the migration the functions do not exist: say "not found" instead of a server error.
  if (isMissingStorage(error)) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const known: Record<string, [string, number]> = {
    learning_disabled: ["not_found", 404],
    not_allowed: ["forbidden", 403],
    unauthenticated: ["unauthenticated", 401],
    shelf_full: ["shelf_full", 409],
    bad_key: ["bad_request", 400],
    bad_status: ["bad_status", 400],
    bad_note: ["bad_note", 400],
    bad_request: ["bad_request", 400],
    bad_timezone: ["bad_timezone", 400],
    bad_location: ["bad_location", 400],
    bad_week: ["bad_week", 400],
    bad_title: ["bad_title", 400],
    bad_cadence: ["bad_cadence", 400],
    bad_date: ["bad_date", 400],
    bad_items: ["bad_items", 400],
    plan_full: ["plan_full", 409],
    too_many_plans: ["too_many_plans", 409],
    active_plan_exists: ["active_plan_exists", 409],
  };
  for (const [code, [name, status]] of Object.entries(known)) {
    if (m === code) return NextResponse.json({ error: name }, { status, headers: noStore });
  }
  logFailure(operation, error);
  return NextResponse.json({ error: "failed" }, { status: 500, headers: noStore });
}

/** Database codes that mean "the learning table or function does not exist": PostgREST schema-cache misses and Postgres undefined table/function. */
const MISSING_OBJECT_CODES = new Set(["PGRST205", "PGRST202", "42P01", "42883"]);
export const isMissingStorage = (error: { code?: string } | null | undefined): boolean => !!error?.code && MISSING_OBJECT_CODES.has(error.code);

/**
 * Whether the learning tables exist for the signed-in member: "present" (the read worked), "absent" (they do not exist,
 * e.g. before the migration) or "unknown" (the read failed for another reason, or nobody is signed in). Reads at most one
 * of the member's own rows; never touches the feature flag, so data rights stay reachable after a rollback.
 */
export async function learningStorageState(): Promise<"present" | "absent" | "unknown"> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return "unknown";
    const { error } = await supabase.from("shelf_items").select("id").eq("user_id", user.id).limit(1);
    if (!error) return "present";
    if (isMissingStorage(error)) return "absent";
    logFailure("storage probe", error);
    return "unknown";
  } catch {
    return "unknown";
  }
}

/** The member's shelf. A failed read throws: it is never shown as an empty shelf. */
export async function loadShelf(supabase: SupabaseClient, userId: string): Promise<ShelfRow[]> {
  const { data, error } = await supabase
    .from("shelf_items")
    .select(SHELF_COLUMNS)
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(500);
  if (error) {
    logFailure("shelf read", error);
    throw new LearningDataError(error.code ?? "unknown");
  }
  return (data ?? []) as ShelfRow[];
}

export const PLAN_COLUMNS = "id, title, subject, level, language, format, sessions_per_week, minutes_per_session, goal, start_date, status, updated_at";
export const PLAN_ITEM_COLUMNS = "id, plan_id, position, item_key, note, done_at";

/**
 * The member's plans and their tasks. "absent" means the plan tables do not exist yet (before migration 0089): the planner is
 * then hidden and the rest of My Learning is unaffected. Any other failed read throws; it is never shown as "no plans".
 */
export async function loadPlans(supabase: SupabaseClient, userId: string): Promise<{ state: "absent" } | { state: "ok"; plans: PlanRow[]; items: PlanItemRow[] }> {
  const plans = await supabase.from("learning_plans").select(PLAN_COLUMNS).eq("user_id", userId).order("updated_at", { ascending: false }).limit(12);
  if (plans.error) {
    if (isMissingStorage(plans.error)) return { state: "absent" };
    logFailure("plans read", plans.error);
    throw new LearningDataError(plans.error.code ?? "unknown");
  }
  const rows = (plans.data ?? []) as PlanRow[];
  if (rows.length === 0) return { state: "ok", plans: [], items: [] };
  const items = await supabase.from("learning_plan_items").select(PLAN_ITEM_COLUMNS).eq("user_id", userId).order("position", { ascending: true }).limit(12 * 60);
  if (items.error) {
    logFailure("plan tasks read", items.error);
    throw new LearningDataError(items.error.code ?? "unknown");
  }
  return { state: "ok", plans: rows, items: (items.data ?? []) as PlanItemRow[] };
}

export async function loadSettings(supabase: SupabaseClient, userId: string): Promise<LearningSettings> {
  return (await readSettings(supabase, userId)).settings;
}

/** Settings, and whether the member has never saved any (so a device time zone may be offered). */
export async function readSettings(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from("learning_settings")
    .select("timezone, location, week_starts_on")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    logFailure("settings read", error);
    throw new LearningDataError(error.code ?? "unknown");
  }
  return { unset: data === null, settings: { ...DEFAULT_SETTINGS, ...(data ?? {}) } as LearningSettings };
}

/** The member's Today's Learning choices. A missing row (or a failed read of it) means the defaults: every verified program shows. */
export async function loadProgramPrefs(supabase: SupabaseClient, userId: string): Promise<ProgramPrefs> {
  const { data, error } = await supabase.from("learning_programs").select("hidden_programs, today_visible").eq("id", userId).maybeSingle();
  if (error) {
    // Until the migration is applied the table does not exist (42P01 / PGRST205): defaults, no log noise.
    if (error.code !== "42P01" && error.code !== "PGRST205") logFailure("programs read", error);
    return DEFAULT_PROGRAM_PREFS;
  }
  return programPrefsFromRow(data);
}

export function libraryProjection() {
  return loadLibrary()?.projection ?? null;
}

/**
 * What a Library page needs to show Save controls: null while the feature is
 * off, otherwise whether the viewer is signed in and which keys they saved.
 * One small query, only when the feature is on and the viewer is signed in.
 */
export async function learningLibraryContext(): Promise<{ signedIn: boolean; saved: Set<string> } | null> {
  if (!learningCenterEnabled()) return null;
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (!user) {
      // No session at all is a visitor who is not signed in. Any other failure means we cannot tell, so show nothing.
      if (!authError || authError.name === "AuthSessionMissingError") return { signedIn: false, saved: new Set() };
      logFailure("library auth check", { code: authError.name });
      return null;
    }
    const { data, error } = await supabase.from("shelf_items").select("item_key").eq("user_id", user.id).limit(500);
    if (error) {
      // Never pretend the shelf is empty (that would offer "Save" on items already saved) or that the member is signed out.
      // The Library page simply shows no Save controls this time; nothing else about it changes.
      logFailure("library saved-state read", error);
      return null;
    }
    return { signedIn: true, saved: new Set((data ?? []).map((r: { item_key: string }) => r.item_key)) };
  } catch {
    logFailure("library saved-state read", { code: "exception" });
    return null;
  }
}
