import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { attributionStart, fromOwnPage, smallJson } from "@/lib/attribution/server";
import { DIRECT, knownSource } from "@/lib/attribution/tags";

export const dynamic = "force-dynamic";

/**
 * Adds a finished registration to this month's total for its source, once per account.
 *
 * The account comes from the session, never from the request. The source goes into a total and nowhere else: do not log
 * it here, and do not store it with the account.
 */
export async function POST(request: Request) {
  const start = attributionStart();
  if (!start) return new NextResponse(null, { status: 404 });
  const body = fromOwnPage(request) ? await smallJson(request) : null;
  if (!body) return NextResponse.json({ done: false }, { status: 400 });

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ done: false }, { status: 401 });

  try {
    const { data: result, error } = await createAdminClient().rpc("attribution_add_registration", {
      p_user: data.user.id,
      p_source: body.source ? knownSource(body.source) : DIRECT,
      p_from: start.toISOString(),
    });
    if (error) {
      console.error("attribution: registration not counted", error.code);
      return NextResponse.json({ done: false }, { status: 503 });
    }
    return NextResponse.json({ done: result !== "not_yet" });
  } catch {
    console.error("attribution: registration not counted");
    return NextResponse.json({ done: false }, { status: 503 });
  }
}
