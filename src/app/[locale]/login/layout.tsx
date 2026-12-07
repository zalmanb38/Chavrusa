import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { pageMetadata } from "@/lib/seo";

/**
 * Here only to give the page a title of its own. The log-in page is a
 * Client Component, and a Client Component cannot export metadata, so the
 * title has to come from the segment's layout instead.
 *
 * The word is the one already on the site — the navigation's log-in label
 * — rather than a new string to translate.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Nav" });
  const tMeta = await getTranslations({ locale, namespace: "Meta" });
  return pageMetadata({
    locale,
    path: "/login",
    title: t("login"),
    description: tMeta("description"),
  });
}

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
