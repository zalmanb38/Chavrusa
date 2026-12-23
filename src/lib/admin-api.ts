import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * The server-side gate for the admin API routes, matching the one the
 * admin pages use: the is_admin check runs against the caller's own
 * session, never against anything the request body claims, and a
 * non-admin gets a 404 rather than a 403 — no reason to confirm the
 * route exists.
 *
 * Returns either a response to send back untouched, or the caller's id
 * alongside a service-role client. The service role is what lets these
 * routes reach past RLS into auth.users, which is where a login lives
 * and where the client-side admin writes could never go.
 */
export async function requireAdminRequest(): Promise<
  { response: NextResponse; adminId?: never; admin?: never } | {
    response?: never;
    adminId: string;
    admin: AdminClient;
  }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      response: NextResponse.json({ error: "unauthenticated" }, { status: 401 }),
    };
  }

  const { data: me } = await supabase
    .from("profiles")
    .select("is_admin, suspended")
    .eq("id", user.id)
    .maybeSingle();

  if (!me?.is_admin || me.suspended) {
    return {
      response: NextResponse.json({ error: "not_found" }, { status: 404 }),
    };
  }

  return { adminId: user.id, admin: createAdminClient() };
}

/**
 * Record an admin action against the member it was taken on.
 *
 * Best-effort on purpose: the log is there so that an edit or a deletion
 * can be traced back to whoever made it, but a log that fails is not a
 * reason to refuse the action itself — and the table arrives in a
 * migration that may not have been applied yet when this code ships.
 * The failure is still printed, so a log silently going missing shows up
 * in the server logs rather than nowhere.
 */
export async function logAdminAction(
  admin: AdminClient,
  entry: {
    adminId: string;
    action: string;
    targetId: string;
    /** The member's display name, so a deletion still reads as something. */
    targetLabel?: string;
    /** A short, human-readable note — never contact details. */
    detail?: string;
  },
) {
  const { error } = await admin.from("admin_actions").insert({
    admin_id: entry.adminId,
    action: entry.action,
    target_id: entry.targetId,
    target_label: entry.targetLabel ?? "",
    detail: entry.detail ?? "",
  });

  if (error) {
    console.error("Admin action log failed", entry.action, error.message);
  }
}
