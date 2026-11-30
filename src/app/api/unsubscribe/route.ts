import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { LIST_COLUMN, readUnsubscribeToken } from "@/lib/unsubscribe";

export const dynamic = "force-dynamic";

/**
 * The endpoint behind the List-Unsubscribe header, and behind the
 * "turn these back on" button on the unsubscribe page.
 *
 * Nobody is signed in here. The token in the link is the authorisation:
 * it is an HMAC over the member's id and which list, so it can only ever
 * switch a setting for the person it was mailed to, and a tampered id
 * fails the signature rather than reaching the database.
 *
 * Writes with the service role because notification_preferences has no
 * policy for anybody but the row's owner (0034), and the owner is not
 * signed in at this point — which is the whole point of the link.
 *
 * One-click unsubscribe (RFC 8058) is a POST with a
 * `List-Unsubscribe=One-Click` body, sent by the mail client with no
 * page shown to the reader, so this answers POST. The same route takes
 * JSON `{ token, on }` from the page's own button.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  let token = url.searchParams.get("t") ?? "";
  // A mail client's one-click POST is an unsubscribe and nothing else;
  // only the page's own button ever asks for the opposite.
  let on = false;

  if ((request.headers.get("content-type") ?? "").includes("application/json")) {
    const body = (await request.json().catch(() => null)) as {
      token?: unknown;
      on?: unknown;
    } | null;

    if (typeof body?.token === "string" && body.token) token = body.token;
    on = body?.on === true;
  }

  const claim = token ? readUnsubscribeToken(token) : null;

  if (!claim) {
    // Terse on purpose: somebody probing the endpoint learns only that
    // it refused them.
    return NextResponse.json({ error: "invalid_token" }, { status: 400 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("unsubscribe: service role not configured");
    return NextResponse.json({ error: "server_misconfigured" }, { status: 500 });
  }

  // Upsert rather than update: a member who has never touched a
  // notification setting has no row, and the first thing they do with
  // one should not be the thing that fails.
  const { error } = await admin.from("notification_preferences").upsert(
    { id: claim.userId, [LIST_COLUMN[claim.list]]: on },
    { onConflict: "id" },
  );

  if (error) {
    console.error(`unsubscribe: write failed for ${claim.list}`, error);
    return NextResponse.json({ error: "write_failed" }, { status: 500 });
  }

  return NextResponse.json({ list: claim.list, on });
}
