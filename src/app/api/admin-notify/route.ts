import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendAdminAlert } from "@/lib/admin-notify";
import { claimDurable, finishDurable } from "@/lib/notification-claims";
import { SITE_URL } from "@/lib/site";

const TYPES = ["report_filed"] as const;
type NotifyType = (typeof TYPES)[number];

/**
 * Admin-bound counterpart of /api/notify: fires an email to the admin
 * inbox for something a signed-in user just wrote to the database, after
 * re-checking the claim against the row itself. The client says "I just
 * filed this report" — only a report that actually names this caller as
 * its reporter can cause an email to go out.
 *
 * English-only and plain text, unlike /api/notify's localized templates:
 * this reaches the site's own admin, not a member in their own language.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const type = body?.type as NotifyType;
  const id = body?.id;

  if (!TYPES.includes(type) || typeof id !== "string" || !id) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("admin-notify: service role not configured");
    return NextResponse.json({ error: "server_misconfigured" }, { status: 500 });
  }

  const { data: row } = await admin
    .from("reports")
    .select(
      "reason, reporter_id, created_at, reported:reported_id(name), reporter:reporter_id(name)",
    )
    .eq("id", id)
    .maybeSingle();

  const report = row as unknown as {
    reason: string;
    reporter_id: string;
    created_at: string;
    reported: { name: string } | null;
    reporter: { name: string } | null;
  } | null;

  // Only the person who filed it can trigger its alert — the same
  // self-only check /api/notify makes before emailing on anyone's behalf.
  if (!report || report.reporter_id !== user.id) {
    return NextResponse.json({ error: "not_applicable" }, { status: 409 });
  }

  // One alert per report, claimed in the database (any worker, any number
  // of repeats) and only while the report is fresh on the database clock;
  // a future-dated or old report sends nothing. An alert interrupted
  // mid-send may be re-taken once, since a lost alert is worse than a
  // duplicate here (src/lib/notification-claims.ts).
  const claimKey = `report_alert:${id}`;
  const claim = await claimDurable(admin, {
    key: claimKey,
    kind: "report_alert",
    writtenAt: report.created_at,
    retryInterrupted: false, // an interrupted send is ambiguous: review, never resend
  });
  if (claim.outcome === "unavailable") {
    return NextResponse.json({ error: "try_again" }, { status: 503 });
  }
  if (claim.outcome !== "claimed" || !claim.token) {
    return NextResponse.json({ error: "not_applicable" }, { status: 409 });
  }

  const reporterName = report.reporter?.name || "Someone";
  const reportedName = report.reported?.name || "someone";

  const alert = await sendAdminAlert({
    subject: `New report: ${reporterName} reported ${reportedName}`,
    text: [
      `${reporterName} reported ${reportedName}.`,
      "",
      `Reason: ${report.reason}`,
      "",
      `Review: ${SITE_URL}/en/admin/reports`,
    ].join("\n"),
  });

  // Provably not sent and retryable: release, so a repeat may try again
  // (bounded in the database). Ambiguous: a person looks, nothing is resent.
  const status = alert.sent
    ? "sent"
    : alert.dispatch === "deferred"
      ? "released"
      : alert.dispatch === "refused"
        ? "failed"
        : "unknown";
  await finishDurable(admin, claimKey, claim.token, status, alert.sent ? undefined : alert.reason?.slice(0, 200));
  return NextResponse.json({ sent: alert.sent });
}
