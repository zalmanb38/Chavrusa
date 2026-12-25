import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import LearningHeader from "@/components/learning/LearningHeader";
import { nextTask, planProgress, planTasks, type PlanRow } from "@/lib/learning-center/plan";
import { describeKey } from "@/lib/learning-center/plan-display";
import { formatDay, requirePlans } from "@/lib/learning-center/plan-page";
import { libraryProjection } from "@/lib/learning-center/server";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Plans" });
  return pageMetadata({ locale, path: "/learning/plans", title: t("title"), description: t("metaDescription"), noindex: true });
}

export default async function PlansPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { plans, items, israel } = await requirePlans(locale, "/learning/plans");
  const t = await getTranslations("Plans");
  const projection = libraryProjection();
  const card = "block rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-4 shadow-[0_6px_18px_rgba(14,36,69,.07)]";
  const btn = "inline-flex min-h-11 items-center justify-center rounded-full bg-[#0e2445] px-5 text-[15px] font-semibold text-white hover:bg-[#16345f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";
  const status = { active: t("statusActive"), paused: t("statusPaused"), archived: t("statusArchived") };

  function summary(p: PlanRow) {
    const tasks = planTasks(p, items.filter((i) => i.plan_id === p.id), israel);
    const prog = planProgress(tasks);
    const next = nextTask(tasks);
    const v = next ? describeKey(next.item_key, projection, locale) : null;
    return { prog, next, v, nextDate: next ? formatDay(locale, next.date) : "" };
  }

  const active = plans.find((p) => p.status === "active") ?? null;
  const others = plans.filter((p) => p !== active);

  function renderCard(p: PlanRow, headline = false) {
    const s = summary(p);
    return (
      <Link key={p.id} href={`/learning/plans/${p.id}`} className={`${card} hover:border-[#c48f2a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-[19px] font-bold text-[#0e2445]"><bdi>{p.title}</bdi></h3>
          <span className="rounded-full bg-[#f7f1e1] px-3 py-0.5 text-[13px] font-semibold text-[#6b4c10]">{status[p.status]}</span>
        </div>
        <p className="mt-1 text-[14.5px] text-[#55657c]">{t("progress", { done: s.prog.done, total: s.prog.total })}</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e8dcc0]" aria-hidden="true"><div className="h-full rounded-full bg-[#c48f2a]" style={{ width: `${s.prog.percent}%` }} /></div>
        {headline && s.next && s.v ? (
          <p className="mt-3 text-[15.5px]">
            <span className="text-[12.5px] font-semibold uppercase tracking-[0.14em] text-[#7a5713] rtl:tracking-normal">{t("nextUp")}</span>{" "}
            {s.v.available ? <bdi className="font-semibold">{locale === "he" && s.v.hebrew ? s.v.hebrew : s.v.latin || s.v.hebrew}</bdi> : <span className="text-[#6b4c10]">{t("unavailable")}</span>}
            <span className="ms-2 text-[14px] text-[#55657c]">{t("due", { date: s.nextDate })}</span>
          </p>
        ) : null}
        {headline && !s.next && s.prog.total > 0 ? <p className="mt-3 font-semibold text-[#0e2445]">{t("allDone")}</p> : null}
      </Link>
    );
  }

  return (
    <div className="library-parchment pb-16">
      <LearningHeader active="plans" title={t("title")} />
      <div className="mx-auto grid max-w-3xl gap-6 px-6 pt-3 sm:px-10">
        <p className="text-[15px] text-[#55657c]">{t("intro")}</p>
        <div><Link href="/learning/plans/new" className={btn}>{t("create")}</Link></div>
        {plans.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#c9d1de] bg-white p-5">
            <p className="font-serif text-[19px] font-bold text-[#0e2445]">{t("empty")}</p>
            <p className="mt-1 text-[15px] text-[#55657c]">{t("emptyHint")}</p>
          </div>
        ) : null}
        {active ? (
          <section aria-labelledby="pl-active" className="grid gap-2">
            <h2 id="pl-active" className="font-serif text-[20px] font-bold text-[#0e2445]">{t("activeH")}</h2>
            {renderCard(active, true)}
          </section>
        ) : null}
        {others.length > 0 ? (
          <section aria-labelledby="pl-other" className="grid gap-2">
            <h2 id="pl-other" className="font-serif text-[20px] font-bold text-[#0e2445]">{t("otherH")}</h2>
            {others.map((p) => renderCard(p))}
          </section>
        ) : null}
        <p className="text-[13.5px] text-[#55657c]">{t("privateNote")}</p>
      </div>
    </div>
  );
}
