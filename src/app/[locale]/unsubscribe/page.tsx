import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import ResubscribeButton from "@/components/ResubscribeButton";
import { createAdminClient } from "@/lib/supabase/admin";
import { LIST_COLUMN, readUnsubscribeToken } from "@/lib/unsubscribe";

// Nothing here may be cached or prerendered: every visit carries a
// different token and writes a different row.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Unsubscribe" });
  // noindex: the only way to this page is a signed link in somebody's
  // own email.
  return {
    title: `${t("title")} · Chavrusa Link`,
    robots: { index: false, follow: false },
  };
}

/**
 * The shell both states share.
 *
 * This is an arrival page, not a document: one sentence, one action, and
 * nothing else on it. So it is centred in the space between nav and
 * footer and held to a single short measure, rather than hugging the top
 * left of an otherwise empty 900px screen. The brass rule carries the
 * same job the heading rule does elsewhere — it marks the top of a
 * statement — without introducing a box, which this design system
 * doesn't use.
 */
function Arrival({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[60vh] items-center px-4 py-12">
      <div className="mx-auto flex w-full max-w-[26rem] flex-col items-center gap-4 text-center">
        {children}
      </div>
    </div>
  );
}

/**
 * The mark above the heading.
 *
 * Square, hairline, 40px: the same vocabulary as everything else on the
 * site, and quiet enough that it reads as punctuation rather than as an
 * illustration. The tick is the one thing the page has to say before any
 * of the words are read — this did happen, you can stop reading.
 */
function DoneMark() {
  return (
    <span
      aria-hidden
      className="flex size-10 items-center justify-center border border-brass"
    >
      <svg
        viewBox="0 0 20 20"
        className="size-5 text-sage-deep"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="square"
      >
        <path d="M4 10.5 L8 14.5 L16 5.5" />
      </svg>
    </span>
  );
}

/**
 * Where the footer link in an email lands.
 *
 * Public by design, and it acts on arrival rather than asking for a
 * confirming click: somebody who has decided to stop an email has
 * decided, and a page that makes them press one more button is a page
 * that sends another email next week. The token in the link is the
 * authorisation — an HMAC over the member's id and the list — so no
 * sign-in is needed and no link can switch off anybody else.
 *
 * Reversible on the spot, which is what makes acting on arrival safe:
 * the same token turns the email back on from the button below.
 */
export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const { t: token } = await searchParams;
  const t = await getTranslations("Unsubscribe");

  const claim = token ? readUnsubscribeToken(token) : null;
  let done = false;

  if (claim) {
    try {
      const admin = createAdminClient();
      const { error } = await admin.from("notification_preferences").upsert(
        { id: claim.userId, [LIST_COLUMN[claim.list]]: false },
        { onConflict: "id" },
      );
      if (error) {
        console.error(`unsubscribe page: write failed`, error);
      } else {
        done = true;
      }
    } catch {
      console.error("unsubscribe page: service role not configured");
    }
  }

  if (!done || !claim || !token) {
    return (
      <Arrival>
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
          {t("invalidTitle")}
        </h1>
        <p className="text-base text-muted">{t("invalidBody")}</p>
        {/* The only way onward from a dead link, so it carries the
            weight of one rather than sitting as a line of body text. */}
        <Link
          href="/profile"
          className="mt-1 rounded-sm bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
        >
          {t("profileLink")}
        </Link>
      </Arrival>
    );
  }

  return (
    <Arrival>
      <DoneMark />

      <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
        {t("title")}
      </h1>

      <p className="text-base">
        {claim.list === "activity" ? t("activityBody") : t("communityBody")}
      </p>

      {/* Everything below the rule is the small print and the way back,
          grouped tightly so the sentence above it can be the whole read
          for anybody who stops there. */}
      <div className="mt-3 flex flex-col items-center gap-3">
        <hr className="w-10 border-0 border-t border-border" />
        <p className="text-sm text-muted">{t("accountNote")}</p>
        <ResubscribeButton token={token} />
        {/* The way out for somebody who meant to unsubscribe and is now
            at a dead end: they arrived from their inbox, possibly having
            never seen the site, and the only other control here offers
            to undo what they just came to do. Quiet on purpose — it is
            an exit, not an invitation. */}
        <Link href="/" className="text-sm text-muted underline">
          {t("homeLink")}
        </Link>
      </div>
    </Arrival>
  );
}
