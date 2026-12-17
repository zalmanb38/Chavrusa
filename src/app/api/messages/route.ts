import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_MESSAGE_LENGTH, isMessageId } from "@/lib/messages";
import { deliver } from "@/lib/notifications";

/**
 * Sending caps. Generous enough that a real back-and-forth never notices,
 * tight enough that the mailbox can't become a broadcast channel.
 *
 * Counted from the messages themselves rather than a separate attempts
 * table: unlike an SMS, a message that fails to send costs nothing, so
 * there is nothing to record but the sends that actually happened.
 */
const MAX_PER_HOUR = 60;
const MAX_PER_THREAD_PER_HOUR = 30;

/**
 * Send a message into a match's thread.
 *
 * Runs on the caller's own session rather than the service role: RLS
 * already states the rule exactly — participant of an accepted match, and
 * the sender is you — so letting the database enforce it keeps one
 * statement of the rule instead of two that could drift.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const payload = await request.json().catch(() => null);
  const requestId =
    typeof payload?.requestId === "string" ? payload.requestId : "";
  const body = typeof payload?.body === "string" ? payload.body.trim() : "";

  // The browser's own id for this send, kept across retries of the same
  // text. Optional, so older pages keep working.
  const clientId = payload?.id === undefined ? null : payload.id;
  if (clientId !== null && !isMessageId(clientId)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  if (!requestId || !body) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (body.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json({ error: "too_long" }, { status: 400 });
  }

  // A retry of a send that did arrive: answer with the stored message and
  // do nothing else (no second row, no second notification, no rate cost).
  // Read on the caller's own session, so only their own thread can match.
  if (clientId) {
    const stored = await findStoredSend(supabase, clientId, requestId, user.id);
    if (stored) {
      return NextResponse.json({ ok: true, id: stored.id, created_at: stored.created_at });
    }
  }

  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const [{ count: sentThisHour }, { count: sentInThread }] = await Promise.all([
    supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("sender_id", user.id)
      .gte("created_at", since),
    supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("sender_id", user.id)
      .eq("connect_request_id", requestId)
      .gte("created_at", since),
  ]);

  if ((sentThisHour ?? 0) >= MAX_PER_HOUR ||
      (sentInThread ?? 0) >= MAX_PER_THREAD_PER_HOUR) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const { data, error } = await supabase
    .from("messages")
    .insert({
      ...(clientId ? { id: clientId } : {}),
      connect_request_id: requestId,
      sender_id: user.id,
      body,
    })
    .select("id, created_at");

  if (error && error.code === "23505" && clientId) {
    // Two copies of the same retry raced: the other one stored it.
    const stored = await findStoredSend(supabase, clientId, requestId, user.id);
    if (stored) {
      return NextResponse.json({ ok: true, id: stored.id, created_at: stored.created_at });
    }
  }

  if (error) {
    console.error("Message send failed", error);
    // An RLS refusal lands here too: not matched, or no longer matched.
    return NextResponse.json({ error: "send_failed" }, { status: 403 });
  }

  // Notify only on the first unread in a thread. A message per email
  // would turn a conversation into a mailbox full of "you have a new
  // message"; one nudge, then silence until they have read it, says the
  // same thing once.
  await notifyIfFirstUnread(requestId, user.id);

  const inserted = data?.[0];
  return NextResponse.json({
    ok: true,
    id: inserted?.id ?? null,
    created_at: inserted?.created_at ?? null,
  });
}

async function findStoredSend(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string,
  requestId: string,
  senderId: string,
): Promise<{ id: string; created_at: string } | null> {
  const { data } = await supabase
    .from("messages")
    .select("id, created_at")
    .eq("id", id)
    .eq("connect_request_id", requestId)
    .eq("sender_id", senderId)
    .maybeSingle();
  return data ?? null;
}

async function notifyIfFirstUnread(requestId: string, senderId: string) {
  try {
    const admin = createAdminClient();

    const { count: unread } = await admin
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("connect_request_id", requestId)
      .eq("sender_id", senderId)
      .is("read_at", null);

    // More than one means an earlier message is still unread, so they
    // have already been told.
    if ((unread ?? 0) !== 1) return;

    const { data: match } = await admin
      .from("connect_requests")
      .select("requester_id, recipient_id, status")
      .eq("id", requestId)
      .maybeSingle();

    if (!match || match.status !== "accepted") return;

    const recipientId =
      match.requester_id === senderId ? match.recipient_id : match.requester_id;

    const { data: sender } = await admin
      .from("profiles")
      .select("name")
      .eq("id", senderId)
      .maybeSingle();

    // Which channels this reaches them on, and whether they are
    // suspended, are decided inside deliver() from their own
    // preferences — the same path the request and session
    // notifications take.
    const result = await deliver({
      admin,
      recipientId,
      kind: "new_message",
      senderName: sender?.name ?? "",
      path: `/matches/${requestId}`,
    });

    if (result.notes.length > 0) {
      console.error("New-message notification", result.notes.join("; "));
    }
  } catch {
    // The message is already saved. A notification failure must not turn
    // a successful send into a failed one.
    console.error("New-message notification failed");
  }
}
