import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { localeAlternates } from "@/lib/seo";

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

export default function SignupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
