import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import LearningHeader from "@/components/learning/LearningHeader";
import YourDataCard from "@/components/learning/YourDataCard";
import { requireOwner } from "@/lib/learning-center/page";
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
  const t = await getTranslations("Learning");
  return (
    <div className="library-parchment pb-16">
      <LearningHeader active="settings" bare title={t("yourDataH")} />
      <div className="mx-auto grid max-w-3xl gap-8 px-6 sm:px-10">
        <div className="-mt-5"><YourDataCard /></div>
      </div>
    </div>
  );
}
