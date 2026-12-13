// Server-side helpers for My Learning Center: the API guard, the member's own
// reads, and the Library-side context. Nothing here reads another member's
// learning data; row-level security (migration 0054) would refuse it anyway.

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadLibrary } from "@/lib/library/data";
import { learningCenterEnabled } from "./flag";
import { sameOrigin } from "./request-guard";
import type { ShelfRow } from "./shelf";
import { DEFAULT_SETTINGS, type LearningSettings } from "./settings";

export const SHELF_COLUMNS = "id, item_key, kind, status, note, created_at, updated_at";

export { isUuid, readJson, sameOrigin } from "./request-guard";

export type ApiContext =
  | { ok: true; supabase: SupabaseClient; user: User }
  | { ok: false; response: NextResponse };

export async function learningApi(request: Request, mutating: boolean): Promise<ApiContext> {
  if (!learningCenterEnabled()) {
    return { ok: false, response: NextResponse.json({ error: "not_found" }, { status: 404 }) };
  }
  if (mutating && !sameOrigin(request)) {
    return { ok: false, response: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, response: NextResponse.json({ error: "unauthenticated" }, { status: 401 }) };
  }
  return { ok: true, supabase, user };
}

export const noStore = { "Cache-Control": "private, no-store" } as const;

export async function loadShelf(supabase: SupabaseClient, userId: string): Promise<ShelfRow[]> {
  const { data, error } = await supabase
    .from("shelf_items")
    .select(SHELF_COLUMNS)
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(500);
  if (error) console.error("learning shelf query failed", error.message);
  return (data ?? []) as ShelfRow[];
}

export async function loadSettings(supabase: SupabaseClient, userId: string): Promise<LearningSettings> {
  const { data, error } = await supabase
    .from("learning_settings")
    .select("timezone, location, week_starts_on")
    .eq("id", userId)
    .maybeSingle();
  if (error) console.error("learning settings query failed", error.message);
  return { ...DEFAULT_SETTINGS, ...(data ?? {}) } as LearningSettings;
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
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { signedIn: false, saved: new Set() };
    const { data } = await supabase.from("shelf_items").select("item_key").eq("user_id", user.id).limit(500);
    return { signedIn: true, saved: new Set((data ?? []).map((r: { item_key: string }) => r.item_key)) };
  } catch {
    return { signedIn: false, saved: new Set() };
  }
}
