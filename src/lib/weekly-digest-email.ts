import { getTranslations } from "next-intl/server";
import { SITE_URL } from "@/lib/site";
import { topicName, topicNameHe } from "@/lib/topic-names";
import { unsubscribeHeaders, unsubscribePageUrl } from "@/lib/unsubscribe";
import type { weeklyDigestTemplateData } from "@/lib/weekly-digest-template";
import {
  COUNT_MARK,
  NAME_MARK,
  cleanName,
  renderWeeklyDigestHtml,
  renderWeeklyDigestText,
  summaryMessageKey,
  type WeeklyDigestCopy,
} from "@/lib/weekly-digest-email-template";

/**
 * Everything the weekly digest sends except the recipient's address: the
 * subject, both bodies and the unsubscribe headers.
 *
 * It takes what weeklyDigestTemplateData() hands back and nothing else, so
 * the only things that reach the email are the recipient's own name, a
 * count of distinct people, and subject keys with the destinations the
 * data function built. No other member's name, id or profile is available
 * here to leak.
 *
 * Group: community, like the welcome email, so it carries the signed
 * unsubscribe link in the footer and the List-Unsubscribe headers.
 */
type DigestTemplate = NonNullable<ReturnType<typeof weeklyDigestTemplateData>>;

export async function buildWeeklyDigestEmail({
  template,
  token,
}: {
  template: DigestTemplate;
  token: string;
}) {
  const locale = template.locale;
  const t = await getTranslations({ locale, namespace: "WeeklyDigestEmail" });
  const name = cleanName(template.profileName);

  const copy: WeeklyDigestCopy = {
    heading: t("heading"),
    // The name is isolated and escaped by the renderer; here it is only a
    // placeholder, so the sentence around it is the translator's.
    greeting: name
      ? t("greetingNamed", { profileName: NAME_MARK })
      : t("greetingAnonymous"),
    // One member reads "a new member ... has joined", several "new members
    // ... have joined"; both are approved wording.
    intro: t(template.matchingCount === 1 ? "introOne" : "intro"),
    summary: t(summaryMessageKey(locale, template.matchingCount), {
      count: COUNT_MARK,
    }),
    sharedLabel: t("sharedLabel"),
    closing: t("closing"),
    action: t("action"),
    alreadyHeading: t("alreadyHeading"),
    alreadyBody: t("alreadyBody"),
    profileLink: t("profileLink"),
    questions: t("questions"),
    contact: t("contact"),
    manage: t("manage"),
    unsubscribe: t("unsubscribe"),
  };

  const base = `${SITE_URL}/${locale}`;
  const links = {
    // The data function's paths already carry the locale; they are
    // destinations on this site and are used as they are.
    action: SITE_URL + template.primaryBrowsePath,
    profile: `${base}/profile`,
    contact: `${base}/contact`,
    manage: `${base}/profile#sec-email`,
    unsubscribe: unsubscribePageUrl(token, locale),
  };
  const data = {
    profileName: name,
    count: template.matchingCount,
    subjects: template.subjects.map((s) => ({
      // Hebrew readers get the Hebrew name alone; every other language
      // keeps the pair, with the page's own direction first.
      label: locale === "he" ? topicNameHe(s.id) : topicName(s.id, locale),
      url: SITE_URL + s.browsePath,
    })),
  };

  return {
    subject: t("subject"),
    text: renderWeeklyDigestText(copy, data, links, locale),
    html: renderWeeklyDigestHtml(copy, data, links, locale),
    headers: unsubscribeHeaders(token),
  };
}
