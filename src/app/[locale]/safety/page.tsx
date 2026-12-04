import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import SafetyGuidelines from "@/components/SafetyGuidelines";
import { getSafetyContent } from "@/content/safety";
import { localeAlternates } from "@/lib/seo";

// Public by design: no auth check here, so it renders for signed-out
// visitors and for crawlers such as Google's OAuth review.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: `${getSafetyContent(locale).title} · Chavrusa Link`,
    alternates: localeAlternates(locale, "/safety"),
  };
}

export default async function SafetyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  return <SafetyGuidelines doc={getSafetyContent(locale)} />;
}
