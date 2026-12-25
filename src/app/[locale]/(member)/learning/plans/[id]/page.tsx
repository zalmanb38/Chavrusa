import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import LearningHeader from "@/components/learning/LearningHeader";
import PlanProgress from "@/components/learning/PlanProgress";
import { isUuid } from "@/lib/learning-center/server";
import { progressLabels, requirePlans, viewTasks } from "@/lib/learning-center/plan-page";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Plans" });
  return pageMetadata({ locale, path: "/learning/plans", title: t("title"), description: t("metaDescription"), noindex: true });
}

export default async function PlanPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!isUuid(id)) notFound();
  const { plans, items, israel } = await requirePlans(locale, `/learning/plans/${id}`);
  const plan = plans.find((p) => p.id === id);
  if (!plan) notFound();
  const t = await getTranslations("Plans");
  const { tasks, dateText } = viewTasks(plan, items.filter((i) => i.plan_id === id), locale, israel);
  const status = { active: t("statusActive"), paused: t("statusPaused"), archived: t("statusArchived") }[plan.status];
  return (
    <div className="library-parchment pb-16">
      <LearningHeader active="plans" title={plan.title} />
      <div className="mx-auto max-w-3xl px-6 pt-3 sm:px-10">
        <Link href="/learning/plans" className="mb-2 inline-flex min-h-11 items-center text-[14.5px] font-semibold text-[#1c4b8f] underline underline-offset-2">{t("backToPlans")}</Link>
        <p className="mb-3 text-[14.5px] text-[#55657c]">
          <span className="me-2 rounded-full bg-[#f7f1e1] px-3 py-0.5 text-[13px] font-semibold text-[#6b4c10]">{status}</span>
          {t("cadence", { sessions: plan.sessions_per_week, minutes: plan.minutes_per_session })}
          {plan.goal ? <span className="block text-[15px] text-[#1b2430]"><bdi>{plan.goal}</bdi></span> : null}
        </p>
        <PlanProgress planId={plan.id} status={plan.status} tasks={tasks} labels={await progressLabels()} locale={locale} dateText={dateText} />
      </div>
    </div>
  );
}
