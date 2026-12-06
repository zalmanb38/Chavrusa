import { getTranslations } from "next-intl/server";
import { hasLocale } from "next-intl";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/site";
import {
  unsubscribeHeaders,
  unsubscribePageUrl,
  unsubscribeToken,
} from "@/lib/unsubscribe";
import {
  renderWelcomeHtml,
  renderWelcomeText,
} from "@/lib/welcome-email-template";

/**
 * The one-time welcome email.
 *
 * Group: community (like the weekly digest) — it is not about the reader's
 * own account, so it carries the footer unsubscribe link and the
 * List-Unsubscribe headers, and is switched off by new_member_emails.
 *
 * Deliberately inert unless WELCOME_EMAIL_ENABLED is "true". Eligibility
 * and the exactly-once claim both live in the database
 * (claim_welcome_email, migration 0051); this file only sends what a claim
 * hands back, and never throws — registration and sign-in must not depend
 * on a mail provider.
 *
 * Outcomes after a claim:
 *   - sent                      -> status "sent"
 *   - provably not sent (no API key, rate limited) -> claim released so a
 *     later sign-in/confirmation can try again
 *   - rejected (other 4xx)      -> "failed", final, never retried
 *   - anything ambiguous (network error, 5xx) -> "unknown", never resent,
 *     because the provider may have accepted it. The Idempotency-Key
 *     guards the 24h window as well.
 */
export type WelcomeResult =
  | "disabled"
  | "not_eligible"
  | "sent"
  | "released"
  | "failed"
  | "unknown";

function pickLocale(registered: string | null, hint?: string | null): string {
  for (const candidate of [registered, hint]) {
    if (candidate && hasLocale(routing.locales, candidate)) return candidate;
  }
  return routing.defaultLocale;
}

export async function maybeSendWelcomeEmail(
  userId: string,
  localeHint?: string | null,
): Promise<WelcomeResult> {
  if (process.env.WELCOME_EMAIL_ENABLED !== "true") return "disabled";

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("claim_welcome_email", {
      p_user: userId,
    });
    if (error) {
      console.error("welcome-email: claim failed", error.message);
      return "not_eligible";
    }
    const claim = (data as { email: string; locale: string | null }[] | null)?.[0];
    if (!claim) return "not_eligible";

    const locale = pickLocale(claim.locale, localeHint);
    const t = await getTranslations({ locale, namespace: "WelcomeEmail" });
    const copy = {
      heading: t("heading"),
      paragraphs: [t("p1"), t("p2"), t("p3")],
      action: t("action"),
      safetyHeading: t("safetyHeading"),
      safetyBody: t("safetyBody"),
      safetyLink: t("safetyLink"),
      wish: t("wish"),
      team: t("team"),
      questions: t("questions"),
      contact: t("contact"),
      manage: t("manage"),
      unsubscribe: t("unsubscribe"),
    };

    const token = unsubscribeToken(userId, "community");
    const links = {
      action: `${SITE_URL}/${locale}/profile`,
      safety: `${SITE_URL}/${locale}/safety`,
      contact: `${SITE_URL}/${locale}/contact`,
      manage: `${SITE_URL}/${locale}/profile#sec-email`,
      unsubscribe: token ? unsubscribePageUrl(token, locale) : null,
    };

    const result = await sendEmail({
      to: claim.email,
      subject: t("subject"),
      text: renderWelcomeText(copy, links),
      html: renderWelcomeHtml(copy, links, locale),
      idempotencyKey: `welcome-${userId}`,
      ...(token ? { headers: unsubscribeHeaders(token) } : {}),
    });

    const now = new Date().toISOString();
    const settle = (status: string, detail?: string) =>
      admin
        .from("welcome_emails")
        .update({ status, finished_at: now, detail: detail ?? null })
        .eq("user_id", userId)
        .eq("status", "claimed");

    if (result.sent) {
      await settle("sent");
      return "sent";
    }

    const reason = result.reason ?? "";
    if (reason === "no_api_key" || reason.startsWith("resend_429")) {
      await admin
        .from("welcome_emails")
        .delete()
        .eq("user_id", userId)
        .eq("status", "claimed");
      return "released";
    }
    if (/^resend_4\d\d/.test(reason)) {
      await settle("failed", reason.slice(0, 300));
      console.error(`welcome-email: rejected for ${userId} (${reason})`);
      return "failed";
    }
    await settle("unknown", reason.slice(0, 300));
    console.error(`welcome-email: outcome unknown for ${userId} (${reason})`);
    return "unknown";
  } catch (err) {
    console.error("welcome-email: unexpected error", err);
    return "unknown";
  }
}
