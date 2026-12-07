import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import SafetyGuidelines from "@/components/SafetyGuidelines";
import { getSafetyContent } from "@/content/safety";
import { metaFor } from "@/lib/page-metadata";

// Public by design: no auth check here, so it renders for signed-out
// visitors and for crawlers such as Google's OAuth review.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return metaFor(locale, "safety", "/safety");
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
