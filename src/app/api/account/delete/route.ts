import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteMemberAccount } from "@/lib/account-deletion";

export const dynamic = "force-dynamic";

/**
 * A member deleting their own account.
 *
 * The Privacy Policy (section 5 and 6) and the Terms (section 9) promise
 * that a member may delete their account at any time and that the profile
 * information is deleted within 30 days, except records that must be kept
 * to investigate a safety report. This deletes straight away, which is
 * inside that window.
 *
 * Shipped INERT: nothing links here yet (the button and its wording need
 * Zalman's approval in four languages), and the route answers 404 until
 * ACCOUNT_SELF_DELETE_ENABLED=true is set in the environment.
 *
 * Refusals, all deliberate:
 *  - no confirmation: the body must carry the account's own email address,
 *    typed by the member, so a stray request or a misclick deletes nothing;
 *  - admin accounts: never deletable from here, same rule as the admin page;
 *  - suspended accounts: suspension is what stops somebody coming straight
 *    back under a new sign-up, and deleting would lift it;
 *  - accounts with an open report against them: the policy keeps records
 *    needed for a safety investigation, and the report is deleted with the
 *    account, so these go through support (`needs_review`) instead.
 */
export async function POST(request: Request) {
  if (process.env.ACCOUNT_SELF_DELETE_ENABLED !== "true") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const typed =
    typeof body?.confirmEmail === "string"
      ? body.confirmEmail.trim().toLowerCase()
      : "";

  if (!user.email || typed !== user.email.trim().toLowerCase()) {
    return NextResponse.json({ error: "confirmation_mismatch" }, { status: 400 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("account delete: service role not configured");
    return NextResponse.json({ error: "server_misconfigured" }, { status: 500 });
  }

  // Read on the service role: the decision is made against known rows, not
  // against whatever RLS happened to show this caller.
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("is_admin, suspended")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("account delete: profile lookup failed", profileError.message);
    return NextResponse.json({ error: "read_failed" }, { status: 500 });
  }

  if (profile?.is_admin || profile?.suspended) {
    return NextResponse.json({ error: "contact_support" }, { status: 403 });
  }

  const { count, error: reportError } = await admin
    .from("reports")
    .select("id", { count: "exact", head: true })
    .eq("reported_id", user.id)
    .eq("status", "open");

  if (reportError) {
    // Fail closed: if we cannot tell whether a report is open, we do not
    // destroy the evidence.
    console.error("account delete: report lookup failed", reportError.message);
    return NextResponse.json({ error: "read_failed" }, { status: 500 });
  }

  if ((count ?? 0) > 0) {
    return NextResponse.json({ error: "needs_review" }, { status: 409 });
  }

  const result = await deleteMemberAccount(admin, user.id);

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  // The browser's own session cookie is now for a login that no longer
  // exists; clearing it is the caller's job (supabase.auth.signOut()).
  return NextResponse.json({
    ok: true,
    // "pending" means some photo files could not be removed yet and are
    // recorded for a retry; the account itself is gone either way.
    photoCleanup: result.leftoverPaths.length > 0 ? "pending" : "done",
  });
}
