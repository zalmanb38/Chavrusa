import { cache } from "react";
import { getRequestAuth } from "@/lib/supabase/request-auth";

/**
 * Whether the signed-in viewer's account is suspended, read once per render.
 *
 * Member pages call this before they read anything about other members, so a
 * suspended account is shown the suspension screen (SuspensionGate) and its
 * page data is never fetched or sent. Anonymous visitors are not suspended.
 * The database rules still refuse a suspended member's writes.
 */
export const isSuspendedMember = cache(async (): Promise<boolean> => {
  const { supabase, user } = await getRequestAuth();
  if (!user) return false;
  const { data } = await supabase.from("profiles").select("suspended").eq("id", user.id).maybeSingle();
  return data?.suspended ?? false;
});
