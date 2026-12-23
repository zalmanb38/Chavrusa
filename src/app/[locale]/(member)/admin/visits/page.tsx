import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import AdminTabs from "@/components/AdminTabs";
import PeriodSelect from "@/components/PeriodSelect";
import QueueLoadError from "@/components/QueueLoadError";
import { requireAdmin } from "@/lib/admin";
import { reportMonths, summarise, type Line, type ReportRow } from "@/lib/attribution/report";
import { attributionStart } from "@/lib/attribution/server";
import { DIRECT, OUTLET_NAMES } from "@/lib/attribution/tags";

/**
 * Aggregate advertising and referral totals. attribution_report() (migration 0080) rounds and withholds before anything
 * reaches this page, and every total here is added up from those rows (lib/attribution/report.ts).
 */
export default async function AdminVisitsPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ period?: string | string[] }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { supabase } = await requireAdmin(locale);
  if (!attributionStart()) notFound();

  const t = await getTranslations("Admin");
  const { period } = await searchParams;
  const { data, error } = await supabase.rpc("attribution_report");
  const rows = (data ?? []) as ReportRow[];
  const months = reportMonths(rows);
  const month = months.find((m) => m.slice(0, 7) === period) ?? null;
  const report = summarise(rows, month);
  const held = rows.find((r) => r.section === "held")?.visits ?? 0;

  const number = new Intl.NumberFormat(locale);
  const monthName = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  // One month is a range; anything added up from several figures is only a lower bound.
  const atLeast = (n: number) => (n > 0 ? t("visitsAtLeast", { count: number.format(n) }) : t("visitsTooFew"));
  const figure = (n: number) =>
    !month ? atLeast(n) : n === 0 ? t("visitsUnderFive") : t("visitsRange", { from: number.format(n), to: number.format(n + 4) });

  const sourceName = (source: string) =>
    source === DIRECT ? t("visitsDirect")
    : OUTLET_NAMES[source] ? OUTLET_NAMES[source]
    : t.has(`visitsSources.${source}`) ? t(`visitsSources.${source}`)
    : t("visitsOther");
  const adName = (content: string | null) =>
    content && t.has(`visitsAds.${content}`) ? t(`visitsAds.${content}`) : t("visitsOther");

  const bars = (lines: Line[], value: (l: Line) => number, twoColumns = false) => {
    const most = Math.max(...lines.map(value), 1);
    return (
      <ul className={`grid gap-x-12 gap-y-4 ${twoColumns ? "lg:grid-cols-2" : ""}`}>
        {lines.map((l) => (
          <li key={`${l.source}/${l.content ?? ""}`} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-4 text-[14.5px]">
              <span className="min-w-0">
                <bdi>{sourceName(l.source)}</bdi>
                {l.content && <span className="text-muted">{" · "}<bdi>{adName(l.content)}</bdi></span>}
              </span>
              <span className="shrink-0 text-[14px] text-muted tabular-nums">{figure(value(l))}</span>
            </div>
            <div aria-hidden="true" className="h-2 border-s border-border">
              <div className="h-full rounded-e-[4px] bg-[var(--color-accent-500)]" style={{ width: `${(value(l) / most) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    );
  };
  const panel = (title: string, body: ReactNode, wide = false) => (
    <section className={`flex min-w-0 flex-col gap-4 rounded-sm border border-border bg-card p-5 ${wide ? "lg:col-span-2" : ""}`}>
      <h2 className="text-[16px] font-semibold">{title}</h2>
      {body}
    </section>
  );
  const stat = (label: string, value: ReactNode) => (
    <div className="flex min-w-0 flex-col gap-1 rounded-sm border border-border bg-card px-5 py-4">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="font-serif text-[20px] leading-tight font-medium break-words tabular-nums">{value}</dd>
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-6 py-7 sm:px-10">
      <div className="flex flex-col gap-3">
        <h1 className="text-[22px] font-semibold sm:text-[24px]">{t("visitsTitle")}</h1>
        <AdminTabs />
      </div>

      {error ? (
        <QueueLoadError message={t("visitsLoadFailed")} />
      ) : months.length === 0 ? (
        <p className="text-sm text-muted">{t("visitsEmpty")}</p>
      ) : (
        <>
          <PeriodSelect
            label={t("visitsPeriod")}
            value={month?.slice(0, 7) ?? ""}
            options={[
              { value: "", label: t("visitsAllTime") },
              ...months.map((m) => ({ value: m.slice(0, 7), label: monthName.format(new Date(`${m}T00:00:00Z`)) })),
            ]}
          />
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {stat(t("visitsVisits"), atLeast(report.totalVisits))}
            {stat(t("visitsRegistrations"), report.totalRegistrations === null ? t("visitsNotShown") : atLeast(report.totalRegistrations))}
            {stat(
              t("visitsLeading"),
              report.leading.length
                ? new Intl.ListFormat(locale, { type: "conjunction" }).format(report.leading.map(sourceName))
                : t("visitsTooFew"),
            )}
          </dl>
          <div className="grid gap-4 lg:grid-cols-2">
            {panel(
              t("visitsBySource"),
              report.visits.length ? bars(report.visits, (l) => l.visits) : <p className="text-sm text-muted">{t("visitsTooFew")}</p>,
            )}
            {panel(
              t("visitsRegistrationsBySource"),
              report.registrations.length ? (
                bars(report.registrations, (l) => l.registrations ?? 0)
              ) : (
                <p className="text-sm leading-relaxed text-muted">{t("visitsWithheld")}</p>
              ),
            )}
            {report.ads.length > 0 && panel(t("visitsByAd"), bars(report.ads, (l) => l.visits, true), true)}
          </div>
          {held > 0 && <p className="text-sm text-muted">{t("visitsHeld", { count: held })}</p>}
        </>
      )}
      <p className="max-w-3xl text-[14px] leading-relaxed text-muted">{t("visitsExplained")}</p>
    </div>
  );
}
