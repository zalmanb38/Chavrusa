import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import ProseDocument from "@/components/ProseDocument";
import YourDataLink from "@/components/learning/YourDataLink";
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
  return metaFor(locale, "privacy", "/privacy");
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const content = getLegalContent(locale);

  return (
    <>
      <ProseDocument
        doc={content.privacy}
        translationNote={content.translationNote}
      />
      {/* Shown only while the Learning Center is on (renders nothing otherwise). */}
      <YourDataLink className="mx-auto w-full max-w-[720px] px-6 pb-10 sm:px-8" />
    </>
  );
}
