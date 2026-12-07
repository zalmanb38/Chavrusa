import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { hasLocale } from "next-intl";
import { createAdminClient } from "@/lib/supabase/admin";
import { createHash } from "node:crypto";
import { PHONE_VERIFICATION_REQUIRED } from "@/lib/verification";
import { digestCalendarGate } from "@/lib/scheduled-mail-calendar";
import { SITE_URL, SUPPORT_EMAIL } from "@/lib/site";
import { sendEmail } from "@/lib/email";
import { renderEmailHtml, renderEmailText } from "@/lib/email-template";
import { topicName } from "@/lib/topic-names";
import { weeklyDigestTemplateData } from "@/lib/weekly-digest-template";
import { TOPIC_KEYS } from "@/lib/profile-options";
import { routing } from "@/i18n/routing";
import {
  unsubscribeHeaders,
  unsubscribePageUrl,
  unsubscribeToken,
} from "@/lib/unsubscribe";

export const dynamic = "force-dynamic";

interface DigestRow {
  recipient_id: string;
  profile_name: string | null;
  email: string;
  languages: string[] | null;
  new_member_count: number;
  shared_topics: string[] | null;
}

/**
 * People pick languages they speak, not an interface language, so their
 * first choice is the best signal we have about what to write to them
 * in. Same rule as /api/notify.
 */
function preferredLocale(languages: string[] | null | undefined): string {
  const first = (languages ?? []).find((l) => hasLocale(routing.locales, l));
  return first ?? routing.defaultLocale;
}

function digestHash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  if (process.env.NEW_MEMBER_DIGEST_ENABLED !== "true") {
    return NextResponse.json({ skipped: "disabled" });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    console.error("new-member-digest: service role not configured");
    return NextResponse.json({ error: "server_misconfigured" }, { status: 500 });
  }

  const { data: edition, error } = await admin.rpc("weekly_digest_open", {
    p_phone: PHONE_VERIFICATION_REQUIRED, p_topics: TOPIC_KEYS,
  });
  if (error || !edition || !Array.isArray(edition.ids) || edition.ids.length > 200 ||
      !Number.isSafeInteger(edition.candidates) || edition.candidates < edition.ids.length) {
    return NextResponse.json({ error: "edition_unavailable" }, { status: 503 });
  }

  const calendar = digestCalendarGate(new Date());
  if (calendar !== "allowed") {
    return NextResponse.json({ deferred: calendar, candidates: edition.candidates });
  }
  const scheduled = Date.parse(edition.week + "T15:00:00Z");
  const totals = {
    missedWeeks: edition.missedWeeks,
    candidates: edition.candidates,
    zero: edition.candidates === 0,
    overflow: Math.max(0, edition.pending - edition.ids.length),
    lateMinutes: Math.max(0, Math.floor((Date.now() - scheduled) / 60000)),
    skipped: edition.candidates - edition.pending,
    accepted: 0,
    failed: 0,
    uncertain: 0,
  };

  for (const id of edition.ids) {
    const args = { p_week: edition.week, p_id: id, p_phone: PHONE_VERIFICATION_REQUIRED };
    try {
      const lookup = await admin.rpc("weekly_digest_read", args);
      if (lookup.error) {
        totals.failed++;
        continue;
      }
      const row: DigestRow | null = lookup.data;
      if (!row) {
        const retired = await admin.rpc("weekly_digest_claim", {
          ...args, p_content: null, p_fingerprint: null,
        });
        if (retired.error) totals.failed++;
        else totals.skipped++;
        continue;
      }
      if (row.recipient_id !== id || !row.email || !(row.new_member_count > 0)) {
        totals.skipped++;
        continue;
      }
      const locale = preferredLocale(row.languages);
      const t = await getTranslations({ locale, namespace: "Emails" });

      const template = weeklyDigestTemplateData(row, locale, edition.week);
      const subjects = template?.subjects
        .map(({ id }) => topicName(id, locale))
        .join(", ");

      const token = unsubscribeToken(row.recipient_id, "community");
      if (!template || !token || !subjects) {
        totals.failed++;
        continue;
      }
      const tEmail = await getTranslations({ locale, namespace: "Email" });

      const content = {
        heading: t("newMembersHeading", { count: row.new_member_count }),
        paragraphs: [
          t("newMembersBody", { count: row.new_member_count, subjects }),
        ],
        action: { label: t("newMembersAction"), url: SITE_URL + template.primaryBrowsePath },
        footnote: t("newMembersFootnote"),
        unsubscribe: { label: tEmail("unsubscribeLink"), url: unsubscribePageUrl(token, locale) },
      };
      const message = {
        to: row.email,
        subject: t("newMembersSubject", { count: row.new_member_count }),
        text: renderEmailText(content, locale),
        html: renderEmailHtml(content, locale),
        headers: unsubscribeHeaders(token),
      };
      const fingerprint = digestHash(JSON.stringify([locale, message, process.env.CONTACT_FROM_EMAIL ?? "noreply@chavrusalink.com", SUPPORT_EMAIL]));
      const key = digestHash(JSON.stringify(["weekly-new-member", id, edition.week]));
      const claimStarted = Date.now();
      const claim = await admin.rpc("weekly_digest_claim", {
        ...args, p_content: row, p_fingerprint: fingerprint,
      });
      if (claim.error) {
        totals.failed++;
        continue;
      }
      if (claim.data !== "claimed") {
        if (claim.data === "uncertain") totals.uncertain++;
        else totals.skipped++;
        continue;
      }
      if (Date.now() - claimStarted >= 60000) {
        totals.uncertain++;
        continue;
      }
      const dispatch = new Date();
      const gate = digestCalendarGate(dispatch);
      const inEdition = +dispatch >= scheduled && +dispatch < scheduled + 7 * 86400000;
      if (gate !== "allowed" || !inEdition) {
        // A previous attempt may already have reached Resend. Preserve its
        // fingerprint, lease and retry deadline even when this attempt stops here.
        const deferred = gate === "allowed" ? "outside_edition" : gate;
        console.info("new-member-digest", { ...totals, deferred });
        return NextResponse.json({ ...totals, deferred });
      }
      const result = await sendEmail({ ...message, idempotencyKey: key, timeoutMs: 30000 });
      if (!result.sent) {
        const rejected = result.reason === "no_api_key" ||
          /^resend_4(00|01|03|22)\b/.test(result.reason ?? "");
        if (rejected) totals.failed++;
        else totals.uncertain++;
        continue;
      }
      totals.accepted++;
      try {
        const saved = await admin.rpc("weekly_digest_accept", {
          p_week: edition.week, p_id: id, p_fingerprint: fingerprint,
        });
        if (saved.error || saved.data !== true) totals.uncertain++;
      } catch {
        totals.uncertain++;
      }
    } catch {
      totals.failed++;
    }
  }
  console.info("new-member-digest", totals);
  return NextResponse.json(totals);
}
