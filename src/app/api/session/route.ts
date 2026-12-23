import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadNeedsCount } from "@/lib/in-app-notifications";
import { mayBeNewRegistration } from "@/lib/attribution/server";
import { aiChavrusaOffered } from "@/lib/ai-chavrusa/offered";

/**
 * What the header needs to know about the viewer, for the pages that are
 * rendered once for everyone (see SessionNav). Display only: nothing here
 * grants access. Every member page and every database rule still decides
 * for itself from the session cookie, exactly as before.
 *
 * Never cached, and never shared between members. Reports only the
 * viewer's own numbers and never returns an id, an email or a name.
 */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" };

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ signedIn: false }, { headers: NO_STORE });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("is_admin, suspended")
    .eq("id", user.id)
    .maybeSingle();

  // Each number is null when its own read failed, so the bell says
  // "unavailable" rather than showing a false zero.
  // A suspended account gets the signed-in header and nothing about its
  // connections: no counts, no admin or AI flags.
  // If the standing cannot be read, treat it as suspended: nothing is returned.
  const quiet = profileError !== null || profile?.suspended === true;
  const needs = quiet ? { unreadMessages: 0, count: 0 } : await loadNeedsCount(supabase, user.id);

  return NextResponse.json(
    {
      signedIn: true,
      isAdmin: quiet ? false : (profile?.is_admin ?? false),
      unreadMessages: needs.unreadMessages ?? 0,
      needsCount: needs.count,
      aiOffered: quiet ? false : aiChavrusaOffered(user.id),
      // Whether this account may still need counting for advertising totals (false while they are switched off).
      newAccount: mayBeNewRegistration(user.created_at, user.email_confirmed_at),
    },
    { headers: NO_STORE },
  );
}
