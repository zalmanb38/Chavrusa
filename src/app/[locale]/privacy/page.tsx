import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import ProseDocument from "@/components/ProseDocument";
import YourDataLink from "@/components/learning/YourDataLink";
import { getLegalContent } from "@/content/legal";
import { aiChavrusaOffered } from "@/lib/ai-chavrusa/offered";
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
  // The AI disclosure appears together with the feature it describes.
  let doc = content.privacy;
  if (aiChavrusaOffered()) {
    const t = await getTranslations("AiChavrusa");
    doc = {
      ...doc,
      blocks: [...doc.blocks, { type: "h2", text: t("privacyTitle") }, { type: "p", text: t("privacyBody") }],
    };
  }

  return (
    <>
      <ProseDocument
        doc={doc}
        translationNote={content.translationNote}
      />
      {/* Shown only while the Learning Center is on (renders nothing otherwise). */}
      <YourDataLink className="mx-auto w-full max-w-[720px] px-6 pb-10 sm:px-8" />
    </>
  );
}
