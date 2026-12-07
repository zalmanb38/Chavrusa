import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { maybeSendWelcomeEmail } from "@/lib/welcome-email";

export const dynamic = "force-dynamic";

/**
 * Called by the one-time /confirm-age screen after the member confirms
 * (Google sign-ups reach 18+ confirmation after the auth callback, so
 * this is their trigger). Acts only for the signed-in caller; eligibility
 * and once-only are decided in the database, so calling it repeatedly or
 * from anywhere cannot cause a second or an unwarranted send.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { locale?: unknown };
  const hint = typeof body.locale === "string" ? body.locale : null;
  const result = await maybeSendWelcomeEmail(data.user.id, hint);
  return NextResponse.json({ ok: true, result: result === "sent" ? "sent" : "done" });
}
