import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import ProseDocument from "@/components/ProseDocument";
import { getLegalContent } from "@/content/legal";
import { metaFor } from "@/lib/page-metadata";

// Public by design: no auth check here, so it renders for signed-out
// visitors and for crawlers such as Google's OAuth review.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return metaFor(locale, "terms", "/terms");
}

export default async function TermsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const content = getLegalContent(locale);

  return (
    <ProseDocument
      doc={content.terms}
      translationNote={content.translationNote}
    />
  );
}
