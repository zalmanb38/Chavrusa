import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

/**
 * Here only to give the page a title of its own. The forgot-password page
 * is a Client Component, and a Client Component cannot export metadata, so
 * the title has to come from the segment's layout instead.
 *
 * The words are the ones already on the site — the heading of the page
 * itself — rather than a new string to translate.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: `${t("forgotPasswordTitle")} · Chavrusa Link` };
}

export default function ForgotPasswordLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
