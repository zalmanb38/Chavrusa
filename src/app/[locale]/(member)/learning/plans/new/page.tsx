import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import LearningHeader from "@/components/learning/LearningHeader";
import PlanBuilder from "@/components/learning/PlanBuilder";
import { builderLabels, requirePlans, shelfOptions } from "@/lib/learning-center/plan-page";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Plans" });
  return pageMetadata({ locale, path: "/learning/plans/new", title: t("newTitle"), description: t("metaDescription"), noindex: true });
}

export default async function NewPlanPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { supabase, user, plans, israel } = await requirePlans(locale, "/learning/plans/new");
  const t = await getTranslations("Plans");
  const today = new Date().toISOString().slice(0, 10);
  const shelf = await shelfOptions(supabase, user.id, locale);
  const lang = ["en", "he", "fr", "es"].includes(locale) ? locale : "en";
  return (
    <div className="library-parchment pb-16">
      <LearningHeader active="plans" title={t("newTitle")} />
      <div className="mx-auto max-w-3xl px-6 pt-3 sm:px-10">
        <Link href="/learning/plans" className="mb-3 inline-flex min-h-11 items-center text-[14.5px] font-semibold text-[#1c4b8f] underline underline-offset-2">{t("backToPlans")}</Link>
        <PlanBuilder
          initial={{ title: "", subject: "", level: "beginner", language: lang, format: "mixed", sessionsPerWeek: 3, minutesPerSession: 20, goal: "", startDate: today, status: "active", tasks: [] }}
          labels={await builderLabels()}
          locale={locale}
          shelf={shelf}
          hasOtherActive={plans.some((p) => p.status === "active")}
          israel={israel}
        />
      </div>
    </div>
  );
}
