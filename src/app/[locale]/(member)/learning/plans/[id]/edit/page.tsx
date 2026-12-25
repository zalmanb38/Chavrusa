import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import LearningHeader from "@/components/learning/LearningHeader";
import PlanBuilder from "@/components/learning/PlanBuilder";
import { isUuid } from "@/lib/learning-center/server";
import { builderLabels, builderTasks, requirePlans, shelfOptions } from "@/lib/learning-center/plan-page";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Plans" });
  return pageMetadata({ locale, path: "/learning/plans", title: t("editTitle"), description: t("metaDescription"), noindex: true });
}

export default async function EditPlanPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!isUuid(id)) notFound();
  const { supabase, user, plans, items, israel } = await requirePlans(locale, `/learning/plans/${id}/edit`);
  const plan = plans.find((p) => p.id === id);
  if (!plan) notFound();
  const t = await getTranslations("Plans");
  const shelf = await shelfOptions(supabase, user.id, locale);
  return (
    <div className="library-parchment pb-16">
      <LearningHeader active="plans" title={t("editTitle")} />
      <div className="mx-auto max-w-3xl px-6 pt-3 sm:px-10">
        <PlanBuilder
          initial={{ id: plan.id, title: plan.title, subject: plan.subject, level: plan.level, language: plan.language, format: plan.format, sessionsPerWeek: plan.sessions_per_week, minutesPerSession: plan.minutes_per_session, goal: plan.goal, startDate: plan.start_date, status: plan.status, tasks: builderTasks(items.filter((i) => i.plan_id === id), locale) }}
          labels={await builderLabels()}
          locale={locale}
          shelf={shelf}
          hasOtherActive={false}
          israel={israel}
        />
      </div>
    </div>
  );
}
