import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Whether a signed-in member may act toward other members: confirmed 18+
 * and not suspended. The API routes that use the service role (which skips
 * the database's row rules) check this themselves, so they hold the same
 * line as migration 0050. Fails closed: a lookup error counts as "no".
 */
export async function mayInteract(
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const [confirmation, profile] = await Promise.all([
    supabase
      .from("age_confirmations")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("suspended")
      .eq("id", userId)
      .maybeSingle(),
  ]);

  if (confirmation.error || profile.error) return false;
  return Boolean(confirmation.data) && profile.data?.suspended !== true;
}

/** A 403 for a member who has to confirm first, or null to carry on. */
export async function requireMayInteract(
  supabase: SupabaseClient,
  userId: string,
): Promise<NextResponse | null> {
  if (await mayInteract(supabase, userId)) return null;
  return NextResponse.json({ error: "age_confirmation_required" }, { status: 403 });
}
