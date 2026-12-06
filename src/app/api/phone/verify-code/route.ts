import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireMayInteract } from "@/lib/age-confirmation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTwilioVerifyService } from "@/lib/twilio-server";

const E164_PHONE = /^\+[1-9]\d{7,14}$/;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // 18+ confirmation and suspension, held here because this route writes
  // with the service role, which skips the database's own rules (0050).
  const notPermitted = await requireMayInteract(supabase, user.id);
  if (notPermitted) return notPermitted;

  const body = await request.json().catch(() => null);
  const phone = body?.phone;
  const code = body?.code;

  if (
    typeof phone !== "string" ||
    !E164_PHONE.test(phone) ||
    typeof code !== "string" ||
    !code
  ) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  try {
    const verifyService = getTwilioVerifyService();
    const check = await verifyService.verificationChecks.create({
      to: phone,
      code,
    });

    if (check.status !== "approved") {
      return NextResponse.json({ error: "code_incorrect" }, { status: 400 });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "twilio_error";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  // Written with the service role: the profiles_protect_privileged trigger
  // deliberately blocks users from setting their own phone_verified flag,
  // so that marking a number verified can only ever follow a real Twilio
  // check like the one just performed above.
  let adminClient;
  try {
    adminClient = createAdminClient();
  } catch {
    return NextResponse.json({ error: "server_misconfigured" }, { status: 500 });
  }

  const { error: updateError } = await adminClient
    .from("profiles")
    .update({ phone, phone_verified: true })
    .eq("id", user.id);

  if (updateError) {
    // 23505: the partial unique index on verified numbers. The code was
    // correct and the SMS did arrive — the number simply already belongs
    // to another account, which is a different situation for the person
    // in front of it and needs its own message.
    if (updateError.code === "23505") {
      return NextResponse.json({ error: "phone_in_use" }, { status: 409 });
    }
    console.error("verify-code: profile update failed", updateError);
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
