import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import LearningHeader from "@/components/learning/LearningHeader";
import YourDataCard from "@/components/learning/YourDataCard";
import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/learning-center/page";
import { learningStorageState } from "@/lib/learning-center/server";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Learning" });
  return pageMetadata({ locale, path: "/learning/your-data", title: t("yourDataH"), description: t("metaDescription"), noindex: true });
}

/**
 * A member's own download and delete-all. Unlike every other Learning page this one is NOT hidden when the feature is
 * switched off: a member can always take or erase what they saved. It shows no tabs (the other pages may not exist).
 */
export default async function YourDataPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireOwner(locale, "/learning/your-data");
  // Before the migration the learning tables do not exist, so there is nothing to download or delete: no such page.
  if ((await learningStorageState()) === "absent") notFound();
  const t = await getTranslations("Learning");
  return (
    <div className="library-parchment pb-16">
      <LearningHeader active="settings" bare title={t("yourDataH")} />
      <div className="mx-auto grid max-w-3xl gap-8 px-6 sm:px-10">
        <div className="mt-3"><YourDataCard embedded headingId="owner-data-title" /></div>
      </div>
    </div>
  );
}
