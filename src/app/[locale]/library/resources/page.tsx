import type { Metadata } from "next";
import SectionRule from "@/components/library/SectionRule";
import BackLinks from "@/components/library/BackLinks";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import SaveControl from "@/components/learning/SaveControl";
import { resourceKey } from "@/lib/learning-center/item-key";
import { learningLibraryContext } from "@/lib/learning-center/server";
import { Link } from "@/i18n/navigation";
import ResultCard, { FormatIcon } from "@/components/library/ResultCard";
import { browseAssociation, browseCounts, browseResources, paginate, parseBrowseFormat, parseBrowseScope, sortBySubject, subjectOrder } from "@/lib/library/browse";
import { TORAH_ORDER_DIR } from "@/lib/library/direction";
import { rowsClass } from "@/lib/library/grid";
import { libraryCategory, libraryCopy, libraryMetaCopy } from "@/lib/library/copy";
import { loadLibrary } from "@/lib/library/data";
import { languageName, subjectSlug } from "@/lib/library/view";
import { filterByLanguage, languageFacets } from "@/lib/library/language";
import { pageMetadata } from "@/lib/seo";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ format?: string | string[]; scope?: string | string[]; subject?: string | string[]; lang?: string | string[]; page?: string | string[] }>;
};

const PAGE = 25;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!loadLibrary()) return {};
  const t = libraryMetaCopy(locale);
  // A browse list is a convenience view of the catalogue, not a landing page: kept out of search results.
  return pageMetadata({ locale, path: "/library/resources", title: t("libraryTitle"), description: t("libraryDescription"), noindex: true });
}

export default async function ResourcesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const lib = loadLibrary();
  if (!lib) notFound();
  const sp = await searchParams;
  const t = libraryCopy(locale);
  // My Learning Center: Save controls exist only while the feature is on.
  const lc = await learningLibraryContext();
  const lt = lc ? await getTranslations({ locale, namespace: "Learning" }) : null;
  const saveLabels = lt
    ? { save: lt("save"), saved: lt("saved"), saveAria: lt("saveAria", { title: "{title}" }), savedAria: lt("savedAria", { title: "{title}" }), bookmark: lt("bookmark"), bookmarked: lt("bookmarked"), signIn: lt("signInToSave"), failed: lt("failed"), shelfFull: lt("shelfFull") }
    : null;
  const query = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (Array.isArray(v) ? v : v === undefined ? [] : [v]).map((x) => [k, x] as [string, string]))).toString();
  const here = `/${locale}/library/resources${query ? `?${query}` : ""}`;
  const saveSlot = (resource: { id: string; title: string }) =>
    lc && saveLabels ? (
      <SaveControl variant="row" itemKey={resourceKey(resource.id)} initialSaved={lc.saved.has(resourceKey(resource.id))} signedIn={lc.signedIn} signInHref={`/${locale}/login?next=${encodeURIComponent(here)}`} title={resource.title} labels={saveLabels} />
    ) : undefined;
  const hasOther = t.has("fOther");
  // Only shown when a media (audio+video) resource actually exists, so the note is never seen with nothing to explain.
  const hasMedia = t.has("fMediaNote") && lib.projection.resources.some((r) => r.format === "media");
  const parsed = parseBrowseFormat(first(sp.format));
  // The Other facet needs its own approved label; until it exists it is neither shown nor applied.
  const format = parsed === "other" && !hasOther ? "all" : parsed;
  // The standalone filter needs its own approved label; until that wording exists it is neither shown nor applied.
  const hasStandaloneLabel = t.has("browseStandalone");
  const scope = hasStandaloneLabel ? parseBrowseScope(first(sp.scope)) : "all";
  const counts = browseCounts(lib.projection, scope);
  const all = sortBySubject(lib.projection, browseResources(lib.projection, format, scope));
  // Subject filter: a subject slug, or "general" for resources tied to no single Sefer. Unknown values mean no filter.
  const subjects = subjectOrder(lib.projection).filter((c) => all.some((x) => x.subject === c));
  const wanted = first(sp.subject);
  const subjectFilter = wanted === "general" ? "general" : (subjects.find((c) => c !== null && subjectSlug(c) === wanted) ?? null);
  const matchedRows = subjectFilter === null ? all : all.filter((x) => (subjectFilter === "general" ? x.subject === null : x.subject === subjectFilter));
  // Language: offered from what the current selection actually holds; unknown values mean no filter.
  const facets = languageFacets(matchedRows.map((x) => x.resource));
  const langSel = facets.find((f) => f.code === first(sp.lang))?.code ?? null;
  const inLanguage = langSel === null ? matchedRows : filterByLanguage(matchedRows, [langSel]);
  const matched = inLanguage.map((x) => x.resource);
  const pg = paginate(inLanguage, Number(first(sp.page)) || 1, PAGE);
  const rows = pg.items;
  const list = rows.map((x) => x.resource);
  // Hebrew-first name of the one Sefer a resource belongs to; none for resources tied to several or to no single Sefer.
  const workById = new Map(lib.projection.works.map((w) => [w.id, w]));
  const seferKicker = (r: (typeof list)[number]) => {
    const w = r.associations.length === 1 ? workById.get(r.associations[0].workId) : undefined;
    return w?.hebrewTitle ? w.hebrewTitle : undefined;
  };
  const subjectKey = (c: string | null) => (c === null ? "general" : subjectSlug(c));
  const qs = (o: { format?: string; scope?: string; subject?: string; lang?: string; page?: number }) => {
    const p = new URLSearchParams();
    const f = o.format ?? (format === "all" ? "" : format);
    const s = o.scope ?? scope;
    if (f && f !== "all") p.set("format", f);
    if (s === "standalone") p.set("scope", s);
    const sub = o.subject ?? (subjectFilter === null ? "" : subjectFilter === "general" ? "general" : subjectSlug(subjectFilter));
    if (sub) p.set("subject", sub);
    const lg = o.lang ?? langSel ?? "";
    if (lg) p.set("lang", lg);
    if (o.page && o.page > 1) p.set("page", String(o.page));
    const q = p.toString();
    return q ? `?${q}` : "";
  };
  const groups: { subject: string | null; rows: typeof rows }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.subject === row.subject) last.rows.push(row);
    else groups.push({ subject: row.subject, rows: [row] });
  }
  const chip = (active: boolean) =>
    `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4 text-[14.5px] sm:px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${
      active ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#d9dee6] bg-white text-[#1b2430]"
    }`;

  // One wrapping row: formats, then the Subject and Language menus. An open menu takes the full width below.
  const filtersBlock = (
    <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="contents" role="group" aria-label={t("filters")}>
            {(
              [
                ["all", "fAll"],
                ["text", "fRead"],
                ["audio", "fListen"],
                ["video", "fWatch"],
                ...(hasOther ? ([["other", "fOther"]] as const) : []),
              ] as const
            ).map(([value, label]) => {
              const inner = (
                <>
                  {value !== "all" && value !== "other" ? <FormatIcon format={value} className="me-2 h-4 w-4" /> : null}
                  {t(label)}
                  <span className="ms-2 text-[13px] opacity-75">{counts[value]}</span>
                </>
              );
              return value !== "all" && counts[value] === 0 ? (
                <span key={value} aria-disabled="true" className="inline-flex min-h-11 cursor-not-allowed items-center rounded-full border border-[#e6e9ee] bg-[#f1f3f6] px-4 text-[14.5px] text-slate-400">
                  {inner}
                </span>
              ) : (
                <Link key={value} href={`/library/resources${qs({ format: value })}`} aria-current={format === value ? "true" : undefined} className={chip(format === value)}>
                  {inner}
                </Link>
              );
            })}
          </div>

          {hasMedia ? <p className="basis-full text-[13px] text-slate-600">{t("fMediaNote")}</p> : null}

          {t.has("filtersReset") && (format !== "all" || subjectFilter !== null || langSel !== null) ? (
            <Link href="/library/resources" className="order-last inline-flex min-h-11 items-center px-2 text-[14.5px] font-semibold text-[#0e2445] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
              {t("filtersReset")}
            </Link>
          ) : null}
  
          {subjects.length > 1 ? (
            <details className="max-w-full open:basis-full" open={subjectFilter !== null}>
              <summary className={`${chip(subjectFilter !== null)} cursor-pointer list-none gap-2`}>
                <bdi>{subjectFilter === null ? t("subjectsH") : subjectFilter === "general" ? t("browseStandalone") : libraryCategory(locale, subjectFilter)}</bdi>
                <span aria-hidden="true">▾</span>
              </summary>
            <div dir={TORAH_ORDER_DIR} className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={t("subjectsH")}>
              <Link href={`/library/resources${qs({ subject: "" })}`} aria-current={subjectFilter === null ? "true" : undefined} className={chip(subjectFilter === null)}>
                {t("fAll")}
              </Link>
              {subjects.map((c) => (
                <Link key={subjectKey(c)} href={`/library/resources${qs({ subject: subjectKey(c) })}`} aria-current={subjectFilter !== null && subjectKey(subjectFilter === "general" ? null : subjectFilter) === subjectKey(c) ? "true" : undefined} className={chip(subjectFilter !== null && subjectKey(subjectFilter === "general" ? null : subjectFilter) === subjectKey(c))}>
                  {c === null ? t("browseStandalone") : libraryCategory(locale, c)}
                </Link>
              ))}
            </div>
            </details>
          ) : null}

          {facets.length > 1 ? (
            <details className="max-w-full open:basis-full" open={langSel !== null}>
              <summary className={`${chip(langSel !== null)} cursor-pointer list-none gap-2`}>
                <bdi>{langSel ? languageName(langSel) : t("langAll")}</bdi>
                <span aria-hidden="true">▾</span>
              </summary>
              <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={t("langAll")}>
                <Link href={`/library/resources${qs({ lang: "" })}`} aria-current={langSel === null ? "true" : undefined} className={chip(langSel === null)}>{t("langAll")}</Link>
                {facets.map((f) => (
                  <Link key={f.code} href={`/library/resources${qs({ lang: f.code })}`} aria-current={langSel === f.code ? "true" : undefined} className={chip(langSel === f.code)}>
                    <bdi>{languageName(f.code)}</bdi>
                    <span className="ms-2 text-[13px] opacity-75">{f.count}</span>
                  </Link>
                ))}
              </div>
            </details>
          ) : null}
  
    </div>
  );

  return (
    <div className="library-parchment pb-16">
      <section className="library-pattern border-b-2 border-[#c48f2a] py-2 text-white">
        <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
          <h1 className="text-center font-serif text-3xl">{t("browseH")}</h1>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
        <BackLinks label="breadcrumb" className="mt-3" items={[{ href: "/library", label: t("crumbLib") }]} />
        <details className="mt-4 rounded-xl border border-[#d9dee6] bg-white p-3 md:hidden">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-[#0e2445] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">{t("filters")}</summary>
          {filtersBlock}
        </details>
        <div className="hidden md:block">{filtersBlock}</div>

        <h2 className="mt-3 font-serif text-xl text-[#0e2445]">{t("resCount", { count: matched.length })}</h2>
        {groups.map((g, gi) => (
          <section key={g.subject ?? "general"} className={gi === 0 ? "mt-2" : "mt-6"}>
            <div className="flex items-center"><SectionRule as="h3" title={g.subject === null ? t("browseStandalone") : libraryCategory(locale, g.subject)} /></div>
            <ul dir={TORAH_ORDER_DIR} className={`mt-3 ${rowsClass(g.rows.length)}`}>
              {g.rows.map(({ resource: r }) => (
                <ResultCard saveSlot={saveSlot(r)} key={r.id} compact item={{ resource: r, association: browseAssociation(r), relevance: "discovery" }} t={t} showBadge={false} hebrew={seferKicker(r)} work={workById.get(browseAssociation(r).workId)} locale={locale} />
              ))}
            </ul>
          </section>
        ))}
        <p className="mt-6 text-[14.5px] text-slate-600">{t.has("pageRange") ? t("pageRange", { from: pg.from, to: pg.to, total: matched.length }) : t("showing", { shown: list.length, total: matched.length })}</p>
        {pg.pages > 1 ? (
          <nav aria-label={t.has("pagesNav") ? t("pagesNav") : "pagination"} className="mt-4 flex flex-wrap items-center gap-2">
            {pg.page > 1 ? (
              <Link href={`/library/resources${qs({ page: pg.page - 1 })}`} rel="prev" aria-label={t.has("pagePrev") ? t("pagePrev") : undefined} className={chip(false)}>
                <span aria-hidden="true" className="rtl:rotate-180">‹</span>
              </Link>
            ) : null}
            {Array.from({ length: pg.pages }, (_, i) => i + 1)
              .filter((n) => n === 1 || n === pg.pages || Math.abs(n - pg.page) <= 2)
              .map((n, i, arr) => (
                <span key={n} className="inline-flex items-center gap-2">
                  {i > 0 && n - arr[i - 1] > 1 ? <span aria-hidden="true">…</span> : null}
                  <Link href={`/library/resources${qs({ page: n })}`} aria-current={n === pg.page ? "page" : undefined} aria-label={t.has("pageN") ? t("pageN", { n }) : undefined} className={chip(n === pg.page)}>
                    {n}
                  </Link>
                </span>
              ))}
            {pg.page < pg.pages ? (
              <Link href={`/library/resources${qs({ page: pg.page + 1 })}`} rel="next" aria-label={t.has("pageNext") ? t("pageNext") : undefined} className={chip(false)}>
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
