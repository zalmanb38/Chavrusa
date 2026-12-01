import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { localeAlternates } from "@/lib/seo";
import SignupAside from "@/components/SignupAside";
import PageMasthead, { MASTHEAD_PHOTOS } from "@/components/PageMasthead";

/**
 * Here only to give the page a title of its own. The sign-up page is a
 * Client Component, and a Client Component cannot export metadata, so the
 * title has to come from the segment's layout instead.
 *
 * The word is the one already on the site — the navigation's sign-up label
 * — rather than a new string to translate.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Nav" });
  return {
    title: `${t("signup")} · Chavrusa Link`,
    alternates: localeAlternates(locale, "/signup"),
  };
}

/**
 * The masthead and the two-column shell for sign-up.
 *
 * Both live here rather than on the page because both have to be Server
 * Components and the page is a Client Component: the masthead needs the
 * title translated on the server, and the rail reads the member count.
 * The masthead also has to sit outside the grid to stay full-bleed.
 *
 * On a wide screen the form keeps its 420px column and the roughly
 * 1000px of paper it used to float in carries the rail. Below `lg` the
 * rail is not rendered at all and this is the single centred column it
 * has always been.
 *
 * Both the masthead and the rail disappear on the confirmation screen,
 * keyed off the `data-signup-sent` the page puts on it — a title still
 * saying "create your account" and a pitch to join have nothing to say
 * to somebody who has just signed up.
 */
export default async function SignupLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Auth" });

  return (
    <div className="has-[[data-signup-sent]]:[&>[data-signup-masthead]]:hidden">
      <div data-signup-masthead>
        <PageMasthead src={MASTHEAD_PHOTOS.auth} width="formWithRail" priority>
          <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
            {t("signupTitle")}
          </h1>
        </PageMasthead>
      </div>

      <div className="mx-auto grid w-full max-w-[420px] px-6 pt-8 pb-12 sm:pt-10 sm:pb-16 lg:max-w-[880px] lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-12 has-[[data-signup-sent]]:lg:max-w-[520px] has-[[data-signup-sent]]:lg:grid-cols-1 has-[[data-signup-sent]]:[&>aside]:hidden">
        <div className="min-w-0">{children}</div>
        <SignupAside />
      </div>
    </div>
  );
}
