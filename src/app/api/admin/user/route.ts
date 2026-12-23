import { NextResponse } from "next/server";
import { requireAdminRequest, logAdminAction } from "@/lib/admin-api";
import { deleteMemberAccount } from "@/lib/account-deletion";

/**
 * The account-level admin actions: the ones that reach the login itself
 * rather than the profile attached to it.
 *
 * All three need the service role, because auth.users is not reachable
 * from a member's session at all — which is why deleting from the admin
 * page used to leave the login behind, with the person able to sign in
 * again to an empty profile.
 */
export async function POST(request: Request) {
  const gate = await requireAdminRequest();
  if (gate.response) return gate.response;
  const { admin, adminId } = gate;

  const body = await request.json().catch(() => null);
  const userId = typeof body?.userId === "string" ? body.userId : "";
  const action = body?.action;

  if (
    !userId ||
    (action !== "delete" &&
      action !== "confirm_email" &&
      action !== "resend_confirmation")
  ) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const { data: target } = await admin
    .from("profiles")
    .select("name, is_admin")
    .eq("id", userId)
    .maybeSingle();

  if (!target) {
    // A login with no profile (nothing else lists it): only deleting it is allowed.
    if (action === "delete" && userId !== adminId) {
      const { data: login } = await admin.auth.admin.getUserById(userId);
      if (login?.user) {
        const result = await deleteMemberAccount(admin, userId);
        if (!result.ok) {
          return NextResponse.json({ error: result.error }, { status: 500 });
        }
        await logAdminAction(admin, {
          adminId,
          action: "orphan_login_deleted",
          targetId: userId,
          targetLabel: "",
          detail: "login without a profile",
        });
        return NextResponse.json({ ok: true, photoCleanup: "done" });
      }
    }
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  if (action === "delete") {
    // The same two guards the buttons carry, repeated here because a
    // disabled button is a courtesy and this is the actual rule: an
    // admin account is not deletable from the admin page, and nobody
    // deletes the account they are signed in as.
    if (target.is_admin || userId === adminId) {
      return NextResponse.json({ error: "not_allowed" }, { status: 403 });
    }

    const result = await deleteMemberAccount(admin, userId);

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    await logAdminAction(admin, {
      adminId,
      action: "account_deleted",
      targetId: userId,
      targetLabel: target.name ?? "",
    });

    return NextResponse.json({
      ok: true,
      photoCleanup: result.leftoverPaths.length > 0 ? "pending" : "done",
    });
  }

  const { data: account, error: accountError } =
    await admin.auth.admin.getUserById(userId);

  if (accountError || !account?.user?.email) {
    console.error("Admin account lookup failed", accountError);
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  if (action === "confirm_email") {
    const { error } = await admin.auth.admin.updateUserById(userId, {
      email_confirm: true,
    });

    if (error) {
      console.error("Admin email confirm failed", error);
      return NextResponse.json({ error: "update_failed" }, { status: 500 });
    }

    await logAdminAction(admin, {
      adminId,
      action: "email_confirmed",
      targetId: userId,
      targetLabel: target.name ?? "",
    });

    return NextResponse.json({ ok: true });
  }

  // resend_confirmation: the same email the sign-up sends, through the
  // same hook, so it arrives looking like every other mail from here.
  const origin = new URL(request.url).origin;
  const { error } = await admin.auth.resend({
    type: "signup",
    email: account.user.email,
    options: { emailRedirectTo: `${origin}/auth/callback?next=/profile` },
  });

  if (error) {
    console.error("Admin confirmation resend failed", error);
    return NextResponse.json({ error: "send_failed" }, { status: 500 });
  }

  await logAdminAction(admin, {
    adminId,
    action: "confirmation_resent",
    targetId: userId,
    targetLabel: target.name ?? "",
  });

  return NextResponse.json({ ok: true });
}
