import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { SITE_URL, SUPPORT_EMAIL } from "@/lib/site";

const MAX_REPLY_LENGTH = 5000;

/**
 * Answer a contact-form message from the admin panel.
 *
 * The reply is stored and emailed to the sender. Those two can come
 * apart — Resend can refuse or be unreachable — so the row records
 * whether the email actually went out rather than letting the panel
 * imply a delivery that never happened.
 *
 * Service role rather than the caller's session: contact_messages has no
 * insert policy by design, so every reply has to come through here, where
 * sending is not optional.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { data: me } = await supabase
    .from("profiles")
    .select("is_admin, suspended")
    .eq("id", user.id)
    .maybeSingle();

  if (!me?.is_admin || me.suspended) {
    // 404 rather than 403: no reason to confirm the route exists.
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const payload = await request.json().catch(() => null);
  const messageId =
    typeof payload?.messageId === "string" ? payload.messageId : "";
  const body = typeof payload?.body === "string" ? payload.body.trim() : "";

  if (!messageId || !body || body.length > MAX_REPLY_LENGTH) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "server_misconfigured" }, { status: 500 });
  }

  const { data: message } = await admin
    .from("contact_messages")
    .select("id, name, email")
    .eq("id", messageId)
    .maybeSingle();

  if (!message) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  // Reply-to is the support mailbox, not the admin's own address: the
  // answer comes from the site, and the sender's response should land
  // where every other contact-form thread already does.
  const result = await sendEmail({
    to: message.email,
    replyTo: SUPPORT_EMAIL,
    subject: "Re: your message to Chavrusa Link",
    text: [
      body,
      "",
      "—",
      "Chavrusa Link",
      SITE_URL,
      "",
      `You sent us a message through ${SITE_URL.replace(/^https:\/\//, "")}/contact. Reply to this email to continue the conversation.`,
    ].join("\n"),
  });

  const { error: insertError } = await admin
    .from("contact_message_replies")
    .insert({
      message_id: message.id,
      body,
      sent_by: user.id,
      email_sent: result.sent,
    });

  if (insertError) {
    return NextResponse.json({ error: "store_failed" }, { status: 500 });
  }

  // Answering is what "handled" means; leaving it in the queue after a
  // reply would just be a second click that always follows the first.
  await admin
    .from("contact_messages")
    .update({ handled: true })
    .eq("id", message.id);

  if (!result.sent) {
    console.error(`admin reply: email not sent (${result.reason})`);
  }

  return NextResponse.json({ success: true, emailSent: result.sent });
}
