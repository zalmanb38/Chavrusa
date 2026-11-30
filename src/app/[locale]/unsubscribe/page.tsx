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
      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-8">
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
          {t("invalidTitle")}
        </h1>
        <p className="text-base">{t("invalidBody")}</p>
        <p>
          <Link href="/profile" className="font-medium text-primary underline">
            {t("profileLink")}
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-8">
      <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">{t("title")}</h1>

      <p className="text-base">
        {claim.list === "activity" ? t("activityBody") : t("communityBody")}
      </p>

      <p className="text-sm text-muted">{t("accountNote")}</p>

      <ResubscribeButton token={token} />
    </div>
  );
}
