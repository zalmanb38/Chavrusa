import { Ornament } from "@/components/library/Ornament";
import { fiveUpRowClass, fourUpRowClass, seferRowClass } from "@/lib/library/grid";
import BackLinks from "@/components/library/BackLinks";
import { paginate } from "@/lib/library/browse";
import { PROMINENT_NAV_SUBJECTS, compactGroup, planSections, splitLabel, talmudKindOf, talmudKindsIn, talmudParam, selectTalmudKind, KETANOS_COLLECTION } from "@/lib/library/subjectnav";
import { subjectNavLabels } from "@/lib/library/navlabels";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import BilingualTitle from "@/components/library/BilingualTitle";
import { libraryCategory, libraryCollection, libraryCopy, libraryMetaCopy } from "@/lib/library/copy";
import { loadLibrary, workSlug } from "@/lib/library/data";
import { searchWorks, MAX_QUERY } from "@/lib/library/search";
import { KEY_WORKS, groupByCollection, shortWorkTitles, subjectSlug, workTitles } from "@/lib/library/view";
import { pageMetadata } from "@/lib/seo";
import ChumashEntries from "@/components/library/ChumashEntries";
import { draftEnabled } from "@/lib/library/draftgate";
import { visibleLearning, type LearningEntry } from "@/lib/library/learning";
import learning from "@/content/library/learning.json";

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<{ q?: string | string[]; limit?: string | string[]; page?: string | string[]; c?: string | string[]; talmud?: string | string[] }>;
};
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const PAGE = 60;

function subjectOf(slug: string) {
  const lib = loadLibrary();
  if (!lib) return null;
  const category = [...new Set(lib.projection.works.map((w) => w.category))].find((c) => subjectSlug(c) === slug);
  return category ? { lib, category } : null;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const found = subjectOf(slug);
  if (!found) return {};
  const sp = await searchParams;
  const m = libraryMetaCopy(locale);
  const subject = libraryCategory(locale, found.category);
  return pageMetadata({
    locale,
    path: `/library/subject/${slug}`,
    title: m("subjectTitle", { subject }),
    description: m("subjectDescription", { subject }),
    noindex: Boolean(first(sp.q) || first(sp.limit) || first(sp.page) || first(sp.c) || first(sp.talmud)),
  });
}

export default async function SubjectPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const found = subjectOf(slug);
  if (!found) notFound();
  const { lib, category } = found;
  const sp = await searchParams;
  const q = (first(sp.q) ?? "").slice(0, MAX_QUERY).trim();
  const t = libraryCopy(locale);
  const subject = libraryCategory(locale, category);

  const inSubject = lib.projection.works.filter((w) => w.category === category);
  // Bavli / Yerushalmi are offered only once verified Yerushalmi Sefarim are catalogued; until then Gemara is one Bavli list.
  const talmudKinds = category === "Gemara" && !q ? talmudKindsIn(inSubject) : [];
  const talmud = selectTalmudKind(talmudKinds, first(sp.talmud));
  const navLabels = subjectNavLabels(t, subject, talmud !== null);
  const pool = talmud ? inSubject.filter((w) => talmudKindOf(w) === talmud) : inSubject;
  const matched = q
    ? searchWorks(lib.index, q).filter((w) => w.category === category)
    : [...pool].sort((a, b) => a.order - b.order);
  // One collection at a time when a collection is chosen (?c=): the Sefarim of a Seder or a Rebbe, without scrolling past the rest.
  const collectionOf = (w: { collection: string | null }) => w.collection;
  const hasCollections = !q && new Set(matched.map(collectionOf)).size > 1 && matched.every((w) => w.collection);
  const colSel = hasCollections ? ([...new Set(matched.map(collectionOf))].find((c) => subjectSlug(c as string) === first(sp.c)) ?? null) : null;
  const scoped = colSel ? matched.filter((w) => w.collection === colSel) : matched;
  // Real pagination (?page=): one page of cards at a time, so every Sefer is reachable however large a collection grows.
  const pg = paginate(scoped, Number(first(sp.page)) || 1, PAGE);
  const list = pg.items;
  const pageHref = (n: number) =>
    `/library/subject/${slug}${(() => {
      const u = new URLSearchParams({ ...(q ? { q } : {}), ...(colSel ? { c: first(sp.c) as string } : {}), ...(talmudParam(talmud) ? { talmud: talmudParam(talmud) } : {}), ...(n > 1 ? { page: String(n) } : {}) }).toString();
      return u ? `?${u}` : "";
    })()}`;
  const pageChip = (active: boolean) =>
    `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4 text-[14.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${active ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#d9dee6] bg-white text-[#1b2430]"}`;
  // Searching shows a flat list; browsing groups by Seder, Chumash/Neviim/Kesuvim or Rebbe in canonical order.
  const navGroups = hasCollections ? groupByCollection(matched) : [];
  // Same-page navigation: each collection is a section with a stable anchor (#neviim, #moed, #rebbe-rashab). Every collection
  // renders its section (capped for very large ones, with a link to its own paged view), so an anchor never points at nothing.
  const plan = planSections(navGroups.map((g) => ({ collection: g.collection as string, count: g.works.length })), subjectSlug);
  const planOf = new Map(plan.map((p) => [p.collection, p]));
  const anchorMode = hasCollections && !colSel;
  const groups = q
    ? [{ collection: null as string | null, works: list }]
    : anchorMode
      ? navGroups.map((g) => ({ collection: g.collection, works: g.works.slice(0, planOf.get(g.collection as string)?.shown ?? g.works.length) }))
      : groupByCollection(list);
  const shownCount = anchorMode ? groups.reduce((n, g) => n + g.works.length, 0) : list.length;
  const talmudQuery = talmudParam(talmud) ? `?talmud=${talmudParam(talmud)}` : "";
  const prominent = PROMINENT_NAV_SUBJECTS.includes(category);
  const compactOf = (works: unknown[]) => !q && compactGroup(category, works.length);
  const chipBase = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";

  // The sefarim a learner most often wants first, shown above the collections; they stay in their collections too.
  const keyWorks = !q && !colSel && pg.page === 1 ? (KEY_WORKS[category] ?? []).map((id) => inSubject.find((w) => w.id === id)).filter((w): w is NonNullable<typeof w> => Boolean(w)) : [];

  const learnEntries = visibleLearning(learning.entries as LearningEntry[], draftEnabled(process.env.LIBRARY_DRAFT_LEARNING));

  return (
    <div className="library-parchment pb-16" data-anchor-nav>
      <section className="library-pattern pb-8 pt-10 text-white">
        <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
          <h1 className="text-center font-serif">
            {locale === "he" ? (
              <span className="block text-5xl sm:text-6xl">{subject}</span>
            ) : (
              <>
                <span lang="he" dir="rtl" className="block text-5xl sm:text-6xl">{libraryCategory("he", category)}</span>
                <span className="mt-1 block text-[26px] text-[#e8cd8a]">{subject}</span>
              </>
            )}
          </h1>
          <Ornament className="mt-4" />
          <p className="mt-3 text-center text-[#e8cd8a]">{t("sefCount", { count: inSubject.length })}</p>
          <form action={`/${locale}/library/subject/${slug}`} method="get" role="search" className="mx-auto mt-6 flex max-w-xl gap-2">
            <label htmlFor="subject-q" className="sr-only">
              {t("subjSearch", { subject })}
            </label>
            <input
              id="subject-q"
              name="q"
              type="search"
              maxLength={MAX_QUERY}
              defaultValue={q}
              placeholder={t("subjSearch", { subject })}
              className="min-h-12 w-full rounded-full border border-[#d9b25f] bg-white px-5 text-[16px] text-[#1b2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8cd8a]"
            />
            <button
              type="submit"
              className="min-h-12 shrink-0 rounded-full bg-[#c48f2a] px-6 font-semibold text-[#0a1a31] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {t("searchGo")}
            </button>
          </form>
          <BackLinks tone="dark" align="center" label="breadcrumb" className="mt-5" items={[{ href: "/library", label: t("crumbLib") }]} />
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
        {category === "Gemara" && !q && !talmud ? (
          <p className="mt-6 text-center font-serif text-[#0e2445]">
            <span lang="he" className="text-[24px] font-bold">תלמוד בבלי</span>
            {locale === "he" ? null : <bdi className="ms-3 text-[18px] text-[#55657c]">Talmud Bavli</bdi>}
          </p>
        ) : null}
        {talmud ? (
          <nav aria-label={navLabels.talmud} className="mt-6 flex flex-wrap justify-center gap-2">
            {talmudKinds.map((k) => (
              <Link key={k} href={`/library/subject/${slug}${talmudParam(k) ? `?talmud=${talmudParam(k)}` : ""}`} aria-current={talmud === k ? "true" : undefined} className={`inline-flex min-h-11 items-center rounded-full border px-5 font-serif text-[18px] ${chipBase} ${talmud === k ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#c48f2a] bg-white text-[#0e2445]"}`}>
                <span lang="he">{k === "bavli" ? "תלמוד בבלי" : k === "yerushalmi" ? "תלמוד ירושלמי" : libraryCollection("he", KETANOS_COLLECTION)}</span>
                {locale === "he" ? null : <bdi className="ms-2 text-[14px] opacity-80">{k === "bavli" ? "Talmud Bavli" : k === "yerushalmi" ? "Talmud Yerushalmi" : splitLabel(libraryCollection(locale, KETANOS_COLLECTION)).latin}</bdi>}
              </Link>
            ))}
          </nav>
        ) : null}
        {keyWorks.length > 0 ? (
          <ul dir="rtl" className="mt-6 grid gap-3 sm:grid-cols-3">
            {keyWorks.map((w) => {
              const titles = workTitles(w);
              return (
                <li key={w.id}>
                  <Link href={`/library/${workSlug(w)}`} dir={locale === "he" ? "rtl" : "ltr"} className={`flex h-full min-h-20 flex-col items-center justify-center rounded-2xl border border-[#c48f2a] bg-white px-4 py-3 text-center shadow-[0_6px_18px_rgba(14,36,69,.09)] ${chipBase}`}>
                    <BilingualTitle hebrewOnly={locale === "he"} primary={titles.primary} secondary={titles.secondary} primaryClass="font-serif text-[22px] font-bold leading-tight text-[#0e2445]" secondaryClass="text-[14.5px] text-[#55657c]" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
        {hasCollections ? (
          <nav aria-label={navLabels.collections} className={prominent ? "mt-6 rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-4 shadow-[0_6px_18px_rgba(14,36,69,.09)]" : "mt-6"}>
            <ul dir="rtl" className="flex flex-wrap justify-center gap-2">
              {navGroups.map((g) => {
                const l = splitLabel(libraryCollection(locale, g.collection ?? ""));
                const on = colSel === g.collection;
                const anchor = planOf.get(g.collection as string)?.anchor ?? subjectSlug(g.collection ?? "");
                const chipClass = `flex flex-col items-center justify-center border text-center ${chipBase} ${prominent ? "min-h-14 rounded-xl px-4 py-1.5" : "min-h-11 rounded-full px-4 py-1"} ${on ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#c48f2a] bg-white text-[#0e2445] hover:bg-[#fdf8ec]"}`;
                const inner = (
                  <>
                    <span lang="he" className={`font-serif font-bold leading-tight ${prominent ? "text-[19px]" : "text-[17px]"}`}>{l.hebrew}</span>
                    {l.latin ? <bdi className={`text-[13px] ${on ? "text-[#e8cd8a]" : "text-[#55657c]"}`}>{l.latin}</bdi> : null}
                  </>
                );
                return (
                  <li key={g.collection}>
                    {anchorMode ? (
                      // A plain in-page anchor: no reload, the other collections stay, back/forward move between sections.
                      <a href={`#${anchor}`} className={chipClass}>{inner}</a>
                    ) : (
                      <Link href={`/library/subject/${slug}${talmudQuery}#${anchor}`} aria-current={on ? "true" : undefined} className={chipClass}>{inner}</Link>
                    )}
                  </li>
                );
              })}
            </ul>
            {colSel ? (
              <p className="mt-3 text-center">
                <Link href={`/library/subject/${slug}${talmudQuery}`} className={`inline-flex min-h-11 items-center rounded-full border border-[#0e2445] bg-white px-5 font-semibold text-[#0e2445] ${chipBase}`}>
                  {t("fAll")} · {t("sefCount", { count: matched.length })}
                </Link>
              </p>
            ) : null}
          </nav>
        ) : null}
        {list.length === 0 ? (
          <p className="mt-10 text-slate-700">{t("noWorks")}</p>
        ) : (
          <div className="mt-6">
            {groups.map((g, gi) => (
              <section key={g.collection ?? gi} id={g.collection ? planOf.get(g.collection)?.anchor : undefined} aria-labelledby={g.collection ? `coll-${gi}` : undefined} className={`scroll-mt-24 ${gi === 0 ? "" : "mt-10"}`}>
                {g.collection ? (
                  <div className="mb-5">
                    <h2 id={`coll-${gi}`} className="font-serif text-3xl text-[#0e2445]">
                      <span lang="he">{splitLabel(libraryCollection(locale, g.collection)).hebrew}</span>
                      {splitLabel(libraryCollection(locale, g.collection)).latin ? <bdi className="ms-3 text-[20px] text-[#55657c]">{splitLabel(libraryCollection(locale, g.collection)).latin}</bdi> : null}
                    </h2>
                    <Ornament variant="rule" className="mt-2" />
                  </div>
                ) : null}
                {g.collection === "Chumash" && !q && learnEntries.length > 0 ? (
                  <ChumashEntries works={g.works} entries={learnEntries} locale={locale} opens={t("opens")} sr={t("sr")} />
                ) : (
                <ul dir="rtl" className={g.collection === "Neviim" || g.collection === "Kesuvim" ? fourUpRowClass() : compactOf(g.works) ? fiveUpRowClass() : seferRowClass(g.works.length)}>
            {g.works.map((w) => {
              const titles = shortWorkTitles(w);
              return (
                <li key={w.id}>
                  <Link
                    href={`/library/${workSlug(w)}`}
                    dir={locale === "he" ? "rtl" : "ltr"}
                    className={`flex h-full flex-col items-center justify-center border-[1.5px] border-[#c48f2a] bg-gradient-to-b from-[#12305c] to-[#0a1a31] text-center shadow-[0_8px_22px_rgba(14,36,69,.18)] transition hover:border-[#e8cd8a] hover:shadow-[0_10px_26px_rgba(14,36,69,.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${compactOf(g.works) && g.collection !== "Neviim" && g.collection !== "Kesuvim" ? "min-h-28 rounded-t-[44px] rounded-b-xl px-2 pb-4 pt-6 sm:px-2.5" : "min-h-40 rounded-t-[64px] rounded-b-2xl px-4 pb-6 pt-9"}`}
                  >
                    <BilingualTitle hebrewOnly={locale === "he"} primary={titles.primary} secondary={titles.secondary} primaryClass={compactOf(g.works) && g.collection !== "Neviim" && g.collection !== "Kesuvim" ? "break-words font-serif text-[19px] font-bold leading-tight text-white sm:text-[22px]" : "font-serif text-[28px] font-bold leading-tight text-white"} secondaryClass={compactOf(g.works) && g.collection !== "Neviim" && g.collection !== "Kesuvim" ? "break-words text-[13px] text-[#e8cd8a] sm:text-[13.5px]" : "text-[15px] text-[#e8cd8a]"} />
                  </Link>
                </li>
              );
            })}
                </ul>
                )}
                {anchorMode && g.collection && planOf.get(g.collection)?.truncated ? (
                  <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14.5px] text-slate-600">
                    {t("showing", { shown: planOf.get(g.collection)!.shown, total: planOf.get(g.collection)!.total })}
                    <Link href={`/library/subject/${slug}?c=${subjectSlug(g.collection)}${talmudParam(talmud) ? `&talmud=${talmudParam(talmud)}` : ""}`} className="inline-flex min-h-11 items-center rounded-full border border-[#0e2445] bg-white px-6 font-semibold text-[#0e2445] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
                      {t("more")}
                    </Link>
                  </p>
                ) : null}
              </section>
            ))}
          </div>
        )}
        <p className="mt-6 text-[14.5px] text-slate-600">{t("showing", { shown: shownCount, total: anchorMode ? matched.length : scoped.length })}</p>
        {!anchorMode && pg.pages > 1 ? (
          // Real pages: every Sefer stays reachable however large the collection, and only one page of cards is ever rendered.
          <nav aria-label={t("pagesNav")} className="mt-4 flex flex-wrap items-center gap-2">
            {pg.page > 1 ? (
              <Link href={pageHref(pg.page - 1)} rel="prev" aria-label={t("pagePrev")} className={pageChip(false)}>
                <span aria-hidden="true" className="rtl:rotate-180">‹</span>
              </Link>
            ) : null}
            {Array.from({ length: pg.pages }, (_, i) => i + 1)
              .filter((n) => n === 1 || n === pg.pages || Math.abs(n - pg.page) <= 2)
              .map((n, i, arr) => (
                <span key={n} className="inline-flex items-center gap-2">
                  {i > 0 && n - arr[i - 1] > 1 ? <span aria-hidden="true">…</span> : null}
                  <Link href={pageHref(n)} aria-current={n === pg.page ? "page" : undefined} aria-label={t("pageN", { n })} className={pageChip(n === pg.page)}>
                    {n}
                  </Link>
                </span>
              ))}
            {pg.page < pg.pages ? (
              <Link href={pageHref(pg.page + 1)} rel="next" aria-label={t("pageNext")} className={pageChip(false)}>
                <span aria-hidden="true" className="rtl:rotate-180">›</span>
              </Link>
            ) : null}
          </nav>
        ) : null}

        <p className="mt-12 border-t border-[rgba(196,143,42,.42)] pt-5 text-[14px] text-slate-600">{t("disc")}</p>
      </div>
    </div>
  );
}
