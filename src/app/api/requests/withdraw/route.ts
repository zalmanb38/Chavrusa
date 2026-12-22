import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Withdraw the caller's own request while it is still pending.
 *
 * One conditional DELETE does the ownership check, the pending check and
 * the removal in a single statement, so a recipient accepting at the same
 * moment cannot be raced: if the accept commits first the row is no longer
 * pending and nothing is deleted (409); if this commits first the accept
 * finds no row. An accepted, declined or admin-resolved request is never
 * touched. Silent by design: nothing is sent to the recipient, and no
 * database trigger fires on delete of a pending request.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const requestId = typeof body?.requestId === "string" ? body.requestId : "";
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: deleted, error } = await admin
    .from("connect_requests")
    .delete()
    .eq("id", requestId)
    .eq("requester_id", user.id)
    .eq("status", "pending")
    .select("id");

  if (error) {
    console.error("Withdraw failed", error);
    return NextResponse.json({ error: "delete_failed" }, { status: 500 });
  }
  if (!deleted || deleted.length === 0) {
    // Not theirs, not found, or already answered: one answer for all three,
    // so a stranger learns nothing about a request that isn't theirs.
    return NextResponse.json({ error: "not_pending" }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
