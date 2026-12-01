import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import ProseDocument from "@/components/ProseDocument";
import { getLegalContent } from "@/content/legal";

// MOCKUP ONLY — wording not yet approved.
// "On this page" is the single new user-facing string this redesign needs.
// It is held here, rather than in messages/*.json, until Zalman has signed
// off on the exact wording in all four locales; then it moves to
// Common.onThisPage and this map goes away.
const CONTENTS_LABEL: Record<string, string> = {
  en: "On this page",
  he: "בעמוד זה",
  fr: "Sur cette page",
  es: "En esta página",
};

// Public by design: no auth check here, so it renders for signed-out
// visitors and for crawlers such as Google's OAuth review.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return { title: `${getLegalContent(locale).privacy.title} · Chavrusa Link` };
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
    <ProseDocument
      doc={content.privacy}
      translationNote={content.translationNote}
      contentsLabel={CONTENTS_LABEL[locale] ?? CONTENTS_LABEL.en}
    />
  );
}
