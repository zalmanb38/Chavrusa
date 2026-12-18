import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendAdminAlert } from "@/lib/admin-notify";

export const dynamic = "force-dynamic";

/**
 * The 90-day retention purge for safety reports, their kept conversation
 * evidence and handled contact messages (migrations 0067 and 0068).
 *
 * SHIPPED INACTIVE, in two independent ways:
 *  - it is NOT listed in vercel.json, so nothing calls it on a schedule;
 *  - even when called (by hand, with the cron secret), it only COUNTS what
 *    would go (a dry run) unless RETENTION_PURGE_ENABLED=true is set in the
 *    environment AND the request carries ?confirm=delete.
 *
 * Safeguards that live in the database function, not here:
 *  - an open report is never purged, nor anything with retention_hold = true
 *    (the legal-hold and ongoing-investigation exception);
 *  - a run that would delete more than 100 reports or 500 contact messages
 *    stops with purge_over_limit and deletes nothing;
 *  - every run, dry or real, is written to retention_purge_log.
 *
 * Failure handling: any database error returns 500 and sends the admin inbox
 * an alert; the purge runs in one database transaction, so a failure leaves
 * the data as it was. It is safe to re-run: it only ever removes rows that
 * are already past their 90 days. The route never retries by itself.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const realRun =
    process.env.RETENTION_PURGE_ENABLED === "true" &&
    url.searchParams.get("confirm") === "delete";

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("retention-purge: service role not configured");
    return NextResponse.json({ error: "server_misconfigured" }, { status: 500 });
  }

  const { data, error } = await admin.rpc("purge_expired_safety_records", {
    p_dry_run: !realRun,
  });

  if (error) {
    console.error("retention-purge: failed", error.message);
    // Best effort: tell a person. The alert helper never throws.
    await sendAdminAlert({
      subject: "Chavrusa Link retention purge FAILED",
      text: [
        `The ${realRun ? "real" : "dry-run"} retention purge failed and changed nothing.`,
        `Reason: ${error.message}`,
        "Nothing was retried. Check the retention_purge_log table, then run it again by hand.",
      ].join("\n"),
    }).catch(() => undefined);
    return NextResponse.json({ error: "purge_failed" }, { status: 500 });
  }

  const counts = Object.fromEntries(
    ((data ?? []) as { kind: string; affected: number | string }[]).map((row) => [
      row.kind,
      Number(row.affected),
    ]),
  );

  return NextResponse.json({ ok: true, dryRun: !realRun, counts });
}
