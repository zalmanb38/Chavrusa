import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect as redirectTo } from "next/navigation";
import { Link, redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { ageGateNext } from "@/lib/age-gate";
import { getSafetyContent } from "@/content/safety";
import AuthCard from "@/components/AuthCard";
import AgeConfirmForm from "@/components/AgeConfirmForm";
import LogoutButton from "@/components/LogoutButton";
import YourDataLink from "@/components/learning/YourDataLink";
import PageMasthead, { MASTHEAD_PHOTOS } from "@/components/PageMasthead";

/**
 * The one-time 18+ confirmation (approved 4 Dec 2026). Existing members and
 * Google sign-ups land here once from the proxy; email sign-ups confirm on
 * the form instead and never see it. Same shell as the other sign-in steps:
 * the photo band, then the 420px column on paper.
 *
 * Help, Safety Guidelines and Log Out stay on the screen, and the site's
 * header and footer stay around it, so nobody is stuck here.
 */
export default async function ConfirmAgePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const next = ageGateNext((await searchParams).next, locale);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect({ href: "/login", locale });
    return null;
  }

  // Already confirmed (another tab, another device): straight on.
  const { data: confirmed } = await supabase
    .from("age_confirmations")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (confirmed) redirectTo(next);

  const t = await getTranslations("AgeGate");
  const contact = await getTranslations("Contact");
  const linkClass = "font-medium text-primary underline";

  return (
    <>
      <PageMasthead src={MASTHEAD_PHOTOS.auth} width="form" priority>
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
          {t("title")}
        </h1>
      </PageMasthead>

      <AuthCard footer={<LogoutButton className={linkClass} />}>
        <p className="text-base leading-relaxed">{t("intro")}</p>

        <AgeConfirmForm next={next} />

        <div className="h-px bg-border" />

        <div className="flex flex-col gap-1.5 text-[13px] leading-snug text-muted">
          <p>{t("help")}</p>
          <p className="flex flex-wrap gap-x-[18px] gap-y-1">
            <Link href="/contact" className={linkClass}>
              {contact("title")}
            </Link>
            <Link href="/safety" className={linkClass}>
              {getSafetyContent(locale).title}
            </Link>
          </p>
          {/* Download and delete need no confirmation. Shown only once the tables are known to exist; otherwise
              the Contact link above is the way to ask. Styled like its neighbours, so it follows the theme. */}
          <YourDataLink onlyWhenPresent linkClassName={`inline-flex min-h-6 items-center ${linkClass}`} />
        </div>

        <p className="text-[13px] leading-snug text-muted">{t("under18")}</p>
      </AuthCard>
    </>
  );
}
