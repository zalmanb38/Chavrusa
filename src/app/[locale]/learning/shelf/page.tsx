import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import LearningHeader from "@/components/learning/LearningHeader";
import ShelfList, { type ShelfLabels } from "@/components/learning/ShelfList";
import { describeRow } from "@/lib/learning-center/display";
import { requireMember } from "@/lib/learning-center/page";
import { libraryProjection, loadShelf } from "@/lib/learning-center/server";
import { SHELF_PAGE_SIZE, filterShelf, parseKindFilter, parsePage, parseStatus, shelfCounts, type ShelfKind, type ShelfStatus } from "@/lib/learning-center/shelf";
import { paginate } from "@/lib/library/browse";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Learning" });
  return pageMetadata({ locale, path: "/learning/shelf", title: t("shelfTitle"), description: t("metaDescription"), noindex: true });
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ShelfPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const { supabase, user } = await requireMember(locale, "/learning/shelf");
  const t = await getTranslations("Learning");

  const status = parseStatus(first(sp.status));
  const kind = parseKindFilter(first(sp.kind));
  const all = await loadShelf(supabase, user.id);
  const counts = shelfCounts(all);
  const shown = filterShelf(all, { status, kind });
  const page = paginate(shown, parsePage(first(sp.page)), SHELF_PAGE_SIZE);
  const projection = libraryProjection();
  const entries = page.items.map((r) => describeRow(r, projection, locale, t));

  const labels: ShelfLabels = {
    statusLabel: t("statusLabel"),
    statuses: { saved: t("statusSaved"), learning: t("statusLearning"), done: t("statusDone") },
    noteLabel: t("noteLabel"), notePlaceholder: t("notePlaceholder"), noteSave: t("noteSave"), noteSaved: t("noteSaved"),
    remove: t("remove"), open: t("open"), unavailable: t("unavailable"), failed: t("failed"), findChavrusa: t("findChavrusa"),
  };

  const qs = (changes: { status?: ShelfStatus | null; kind?: ShelfKind | null; page?: number }) => {
    const s = changes.status === undefined ? status : changes.status;
    const k = changes.kind === undefined ? kind : changes.kind;
    const p = new URLSearchParams();
    if (s) p.set("status", s);
    if (k) p.set("kind", k);
    if (changes.page && changes.page > 1) p.set("page", String(changes.page));
    const out = p.toString();
    return `/learning/shelf${out ? `?${out}` : ""}`;
  };
  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[14.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${
      active ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#d9dee6] bg-white text-[#1b2430]"
    }`;
  const kinds: { id: ShelfKind; label: string }[] = [
    { id: "work", label: t("kindWork") }, { id: "resource", label: t("kindResource") },
    { id: "ref", label: t("kindRef") }, { id: "pathway", label: t("kindPathway") },
  ];
  const statusChips: { id: ShelfStatus | null; label: string; n: number }[] = [
    { id: null, label: t("filterAll"), n: counts.all }, { id: "saved", label: t("statusSaved"), n: counts.saved },
    { id: "learning", label: t("statusLearning"), n: counts.learning }, { id: "done", label: t("statusDone"), n: counts.done },
  ];

  return (
    <div className="library-parchment pb-16">
      <LearningHeader active="shelf" title={t("shelfTitle")} intro={t("shelfIntro")} />
      <div className="mx-auto max-w-4xl px-6 sm:px-10">
        <div className="-mt-5 rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-4 shadow-[0_6px_18px_rgba(14,36,69,.09)]">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("statusLabel")}>
            {statusChips.map((c) => (
              <Link key={c.label} href={qs({ status: c.id, page: 1 })} aria-current={status === c.id ? "true" : undefined} className={chip(status === c.id)}>
                {c.label} <span className="text-[13px] opacity-80">{c.n}</span>
              </Link>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label={t("tabShelf")}>
            <Link href={qs({ kind: null, page: 1 })} aria-current={kind === null ? "true" : undefined} className={chip(kind === null)}>{t("filterAll")}</Link>
            {kinds.map((k) => (
              <Link key={k.id} href={qs({ kind: k.id, page: 1 })} aria-current={kind === k.id ? "true" : undefined} className={chip(kind === k.id)}>{k.label}</Link>
            ))}
          </div>
        </div>

        <p className="mt-6 text-[15.5px] text-[#55657c]">{t("itemCount", { count: shown.length })}</p>
        <div className="mt-3">
          {entries.length ? (
            <ShelfList entries={entries} labels={labels} locale={locale} />
          ) : (
            <div className="rounded-xl border border-dashed border-[#c48f2a] bg-white p-6 text-center">
              <p className="text-[16px] text-[#55657c]">{counts.all === 0 ? t("shelfEmpty") : t("emptyFiltered")}</p>
              {counts.all === 0 ? <p className="mt-3"><Link href="/library" className="inline-flex min-h-11 items-center rounded-full bg-[#0e2445] px-5 text-[15px] font-semibold text-white">{t("browseLibrary")}</Link></p> : null}
            </div>
          )}
        </div>

        {page.pages > 1 ? (
          <nav aria-label={t("pagesNav")} className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {page.page > 1 ? <Link href={qs({ page: page.page - 1 })} className={chip(false)}>{t("prev")}</Link> : null}
            <span className="text-[14.5px] text-[#55657c]">{t("pageOf", { page: page.page, pages: page.pages })}</span>
            {page.page < page.pages ? <Link href={qs({ page: page.page + 1 })} className={chip(false)}>{t("next")}</Link> : null}
          </nav>
        ) : null}
      </div>
    </div>
  );
}
