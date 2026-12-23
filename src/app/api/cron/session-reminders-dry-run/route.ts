import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runReminderDryRun } from "@/lib/session-reminders-dry-run";

export const dynamic = "force-dynamic";

/**
 * Counts-only dry run of session reminders. Inert unless
 * SESSION_REMINDERS_DRY_RUN is "true" AND the caller holds CRON_SECRET.
 * It is not listed in vercel.json, so nothing calls it on a schedule;
 * the later five-minute check will call it only when something is due.
 * Sends nothing, ever: this route has no delivery code.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (process.env.SESSION_REMINDERS_DRY_RUN !== "true") {
    return NextResponse.json({ skipped: "disabled" });
  }
  const result = await runReminderDryRun(createAdminClient());
  return NextResponse.json(result);
}
