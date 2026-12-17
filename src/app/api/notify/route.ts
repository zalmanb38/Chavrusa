import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireMayInteract } from "@/lib/age-confirmation";
import { createAdminClient } from "@/lib/supabase/admin";
import { deliver, type NotificationKind } from "@/lib/notifications";
import { claimDurable, finishDurable, outcomeFor } from "@/lib/notification-claims";
import { OTHER_TOPIC, isTopicKey, type TopicKey } from "@/lib/profile-options";

const TYPES = [
  "connect_request",
  "request_accepted",
  "session_proposed",
  "session_confirmed",
] as const;
type NotifyType = (typeof TYPES)[number];

interface Target {
  userId: string;
  senderName: string;
  /** Where the email should land the reader. */
  path: string;
  /**
   * Overrides the notification kind when one request type can mean two
   * different things to the reader — proposing a time and countering one
   * are the same row in two states.
   */
  messageType?: NotificationKind;
  /** What the request named; read from the row, never from the caller. */
  subjects?: TopicKey[];
}

/** A stored subject list, reduced to keys the site still offers. */
function subjectKeys(topics: string[] | null): TopicKey[] {
  return [...new Set(topics ?? [])]
    .filter((t): t is TopicKey => isTopicKey(t) && t !== OTHER_TOPIC)
    .slice(0, 8);
}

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
  const type = body?.type as NotifyType;
  const id = body?.id;

  if (!TYPES.includes(type) || typeof id !== "string" || !id) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  // Everything below is re-checked against the database rather than taken
  // from the request. The client says "this happened" — but only a row
  // that actually says so, with this caller on the right side of it, can
  // cause an email to be sent to someone else.
  let target: Target | null = null;
  // When the row this notification announces was written (database time).
  let writtenAt: string | null = null;

  if (type === "connect_request" || type === "request_accepted") {
    const { data: row } = await supabase
      .from("connect_requests")
      .select(
        "id, status, topics, updated_at, requester_id, recipient_id, requester:requester_id(name), recipient:recipient_id(name)",
      )
      .eq("id", id)
      .maybeSingle();

    const req = row as unknown as {
      status: string;
      updated_at: string;
      topics: string[] | null;
      requester_id: string;
      recipient_id: string;
      requester: { name: string } | null;
      recipient: { name: string } | null;
    } | null;

    if (!req) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }

    writtenAt = req.updated_at;

    if (type === "connect_request") {
      // Only the person who sent it, and only while it's still pending.
      if (req.requester_id !== user.id || req.status !== "pending") {
        return NextResponse.json({ error: "not_applicable" }, { status: 409 });
      }
      target = {
        userId: req.recipient_id,
        senderName: req.requester?.name ?? "",
        path: "/requests",
        subjects: subjectKeys(req.topics),
      };
    } else {
      // Only the recipient, and only once they've actually accepted.
      if (req.recipient_id !== user.id || req.status !== "accepted") {
        return NextResponse.json({ error: "not_applicable" }, { status: 409 });
      }
      target = {
        userId: req.requester_id,
        senderName: req.recipient?.name ?? "",
        path: `/matches/${id}`,
      };
    }
  }

  if (type === "session_confirmed" || type === "session_proposed") {
    const { data: row } = await supabase
      .from("study_sessions")
      .select(
        "id, status, proposed_by, created_at, updated_at, connect_request_id, connect_requests!inner(requester_id, recipient_id)",
      )
      .eq("id", id)
      .maybeSingle();

    const session = row as unknown as {
      status: string;
      proposed_by: string;
      created_at: string;
      updated_at: string;
      connect_request_id: string;
      connect_requests: { requester_id: string; recipient_id: string } | null;
    } | null;

    if (!session?.connect_requests) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }

    writtenAt = session.updated_at;
    const { requester_id, recipient_id } = session.connect_requests;
    const isParticipant = user.id === requester_id || user.id === recipient_id;

    // A proposal is only announceable by the person who made it, and only
    // while it is still outstanding; a confirmation only once it is
    // actually confirmed.
    const applicable =
      type === "session_confirmed"
        ? session.status === "confirmed"
        : session.status === "proposed" && session.proposed_by === user.id;

    if (!isParticipant || !applicable) {
      return NextResponse.json({ error: "not_applicable" }, { status: 409 });
    }

    const otherId = user.id === requester_id ? recipient_id : requester_id;

    const { data: me } = await supabase
      .from("profiles")
      .select("name")
      .eq("id", user.id)
      .maybeSingle();

    // Proposing a time and countering one arrive here identically, so the
    // difference is read from the row rather than taken from the caller:
    // a row that has been updated since it was written is a counter.
    const countered =
      type === "session_proposed" &&
      new Date(session.updated_at) > new Date(session.created_at);

    target = {
      userId: otherId,
      senderName: me?.name ?? "",
      path: `/matches/${session.connect_request_id}`,
      ...(countered ? { messageType: "session_countered" } : {}),
    };
  }

  if (!target || !writtenAt) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("notify: service role not configured");
    return NextResponse.json({ error: "server_misconfigured" }, { status: 500 });
  }

  // Claimed in the database before anything is sent, so concurrent or
  // repeated requests (any number of workers) produce one notification per
  // row state. A stale or future-dated row, a duplicate, or a database
  // that cannot say, sends nothing. See src/lib/notification-claims.ts.
  const claimKey = `${type}:${id}:${writtenAt}`;
  const claim = await claimDurable(admin, { key: claimKey, kind: type, writtenAt });
  if (claim.outcome === "unavailable") {
    return NextResponse.json({ error: "try_again" }, { status: 503 });
  }
  if (claim.outcome !== "claimed" || !claim.token) {
    return NextResponse.json({ error: "not_applicable" }, { status: 409 });
  }

  // From here the recipient's own preferences decide the channels: the
  // address, the verified number and the choice between them are all
  // things only the service role can see, and none of them are the
  // caller's business.
  const result = await deliver({
    admin,
    recipientId: target.userId,
    kind: target.messageType ?? type,
    senderName: target.senderName,
    path: target.path,
    subjects: target.subjects,
  });

  // Recorded with what is actually known. An ambiguous failure (timeout,
  // network error) is never resent automatically: it may have reached the
  // person, and a text costs money. It lands in the human-review queue.
  const finished = await finishDurable(
    admin,
    claimKey,
    claim.token,
    outcomeFor(result),
    result.notes.join("; "),
  );
  if (!finished) console.error(`notify: claim ${claimKey} was no longer ours at finish`);

  if (result.skipped === "recipient_suspended") {
    return NextResponse.json({ skipped: "recipient_suspended" });
  }

  if (result.skipped === "no_recipient") {
    console.error("notify: no recipient", result.notes.join("; "));
    return NextResponse.json({ error: "no_recipient" }, { status: 404 });
  }

  if (result.notes.length > 0) {
    // The action itself already succeeded, so this is logged rather than
    // surfaced — but it must not vanish silently either.
    console.error(`notify: ${type} (${result.notes.join("; ")})`);
  }

  return NextResponse.json({
    sent: result.emailSent || result.smsSent,
    email: result.emailSent,
    sms: result.smsSent,
  });
}
