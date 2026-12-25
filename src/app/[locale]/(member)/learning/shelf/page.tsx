import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import LearningHeader from "@/components/learning/LearningHeader";
import ShelfBooks from "@/components/learning/ShelfBooks";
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
  const query = (first(sp.q) ?? "").trim().slice(0, 80);
  const byTitle = first(sp.sort) === "title";
  const covers = first(sp.view) === "bookshelf";
  const all = await loadShelf(supabase, user.id);
  const counts = shelfCounts(all);
  const projection = libraryProjection();
  // Every row is named before paging, so searching and sorting cover the whole shelf, not one page of it.
  const described = filterShelf(all, { status, kind }).map((r) => describeRow(r, projection, locale, t));
  const needle = query.toLocaleLowerCase(locale);
  const shown = needle ? described.filter((e) => [e.hebrew, e.latin, e.detail, e.note].some((v) => v?.toLocaleLowerCase(locale).includes(needle))) : described;
  if (byTitle) shown.sort((a, b) => ((locale === "he" && a.hebrew) || a.latin || a.hebrew || "").localeCompare((locale === "he" && b.hebrew) || b.latin || b.hebrew || "", locale));
  const page = paginate(shown, parsePage(first(sp.page)), SHELF_PAGE_SIZE);
  const entries = page.items;

  const labels: ShelfLabels = {
    statusLabel: t("statusLabel"),
    statuses: { saved: t("statusSaved"), learning: t("statusLearning"), done: t("statusDone") },
    noteLabel: t("noteLabel"), notePlaceholder: t("notePlaceholder"), noteSave: t("noteSave"), noteSaved: t("noteSaved"),
    remove: t("remove"), open: t("open"), unavailable: t("unavailable"), failed: t("failed"), findChavrusa: t("findChavrusa"), removeConfirm: t("removeConfirm"),
  };

  const qs = (changes: { status?: ShelfStatus | null; kind?: ShelfKind | null; page?: number }) => {
    const s = changes.status === undefined ? status : changes.status;
    const k = changes.kind === undefined ? kind : changes.kind;
    const p = new URLSearchParams();
    if (s) p.set("status", s);
    if (k) p.set("kind", k);
    if (query) p.set("q", query);
    if (byTitle) p.set("sort", "title");
    if (covers) p.set("view", "bookshelf");
    if (changes.page && changes.page > 1) p.set("page", String(changes.page));
    const out = p.toString();
    return `/learning/shelf${out ? `?${out}` : ""}`;
  };
  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border px-2 text-[14px] sm:gap-2 sm:px-4 sm:text-[14.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${
      active ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#d9dee6] bg-white text-[#1b2430]"
    }`;
  const viewHref = (view: "list" | "bookshelf") => {
    const [path, search = ""] = qs({ page: 1 }).split("?");
    const p = new URLSearchParams(search);
    if (view === "bookshelf") p.set("view", view);
    else p.delete("view");
    const out = p.toString();
    return out ? `${path}?${out}` : path;
  };
  const field = "min-h-11 rounded-full border border-[#d9dee6] bg-white px-4 text-[14.5px] text-[#1b2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";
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
      <LearningHeader active="shelf" title={t("shelfTitle")} />
      <div className="mx-auto max-w-4xl px-6 sm:px-10">
        <div className="mt-3 rounded-2xl border border-t-[3px] border-[rgba(196,143,42,.42)] border-t-[#c48f2a] bg-white p-3 shadow-[0_6px_18px_rgba(14,36,69,.09)]">
          <div className="flex flex-wrap gap-1.5 *:flex-auto sm:gap-2 sm:*:flex-none" role="group" aria-label={t("statusLabel")}>
            {statusChips.map((c) => (
              <Link key={c.label} href={qs({ status: c.id, page: 1 })} aria-current={status === c.id ? "true" : undefined} className={chip(status === c.id)}>
                {c.label} <span className="text-[13px] opacity-80">{c.n}</span>
              </Link>
            ))}
          </div>
          <form action={`/${locale}/learning/shelf`} method="get" role="search" className="mt-2 grid grid-cols-2 items-center gap-2 sm:flex">
            {status ? <input type="hidden" name="status" value={status} /> : null}
            {covers ? <input type="hidden" name="view" value="bookshelf" /> : null}
            <input type="search" name="q" defaultValue={query} maxLength={80} placeholder={t("shelfSearch")} aria-label={t("shelfSearch")} className={`${field} col-span-2 min-w-0 sm:flex-1`} />
            <select name="kind" defaultValue={kind ?? ""} aria-label={t("shelfKind")} className={`${field} order-2 w-full min-w-0 sm:order-none sm:w-auto`}>
              <option value="">{t("kindAll")}</option>
              {kinds.map((k) => (
                <option key={k.id} value={k.id}>{k.label}</option>
              ))}
            </select>
            <select name="sort" defaultValue={byTitle ? "title" : ""} aria-label={t("shelfSort")} className={`${field} order-1 col-span-2 w-full min-w-0 sm:order-none sm:w-auto`}>
              <option value="">{t("sortRecent")}</option>
              <option value="title">{t("sortTitle")}</option>
            </select>
            <button type="submit" className="order-3 min-h-11 sm:order-none rounded-full bg-[#0e2445] px-5 text-[14.5px] font-semibold text-white">{t("shelfApply")}</button>
          </form>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[14.5px] text-[#55657c]">{t("itemCount", { count: shown.length })}</p>
          <div className="flex gap-2" role="group" aria-label={t("shelfView")}>
            <Link href={viewHref("list")} aria-current={covers ? undefined : "true"} className={chip(!covers)}>{t("viewList")}</Link>
            <Link href={viewHref("bookshelf")} aria-current={covers ? "true" : undefined} className={chip(covers)}>{t("viewBookshelf")}</Link>
          </div>
        </div>
        <div className="mt-3">
          {entries.length && covers ? (
            <ShelfBooks entries={entries} locale={locale} unavailable={t("unavailable")} />
          ) : entries.length ? (
            <ShelfList entries={entries} labels={labels} locale={locale} />
          ) : (
            <div className="rounded-xl border border-dashed border-[#c48f2a] bg-white p-6 text-center">
              <p className="text-[16px] text-[#55657c]">{counts.all === 0 ? t("shelfEmpty") : t("emptyFiltered")}</p>
              <p className="mt-3">{counts.all === 0 ? <Link href="/library" className="inline-flex min-h-11 items-center rounded-full bg-[#0e2445] px-5 text-[15px] font-semibold text-white">{t("browseLibrary")}</Link> : <Link href={covers ? "/learning/shelf?view=bookshelf" : "/learning/shelf"} className={chip(false)}>{t("clearFilters")}</Link>}</p>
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
