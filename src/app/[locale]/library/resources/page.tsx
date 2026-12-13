import { Ornament } from "@/components/library/Ornament";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import ResultCard, { FormatIcon } from "@/components/library/ResultCard";
import { browseAssociation, browseCounts, browseResources, parseBrowseScope, sortBySubject, subjectOrder } from "@/lib/library/browse";
import { resourceRowClass } from "@/lib/library/grid";
import { libraryCategory, libraryCopy, libraryMetaCopy } from "@/lib/library/copy";
import { loadLibrary } from "@/lib/library/data";
import { parseFormatFilter, subjectSlug } from "@/lib/library/view";
import { pageMetadata } from "@/lib/seo";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ format?: string | string[]; scope?: string | string[]; subject?: string | string[]; limit?: string | string[] }>;
};

const PAGE = 24;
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
  const format = parseFormatFilter(first(sp.format));
  // The standalone filter needs its own approved label; until that wording exists it is neither shown nor applied.
  const hasStandaloneLabel = t.has("browseStandalone");
  const scope = hasStandaloneLabel ? parseBrowseScope(first(sp.scope)) : "all";
  const limit = Math.min(Math.max(Number(first(sp.limit)) || PAGE, PAGE), 500);
  const counts = browseCounts(lib.projection, scope);
  const all = sortBySubject(lib.projection, browseResources(lib.projection, format, scope));
  // Subject filter: a subject slug, or "general" for resources tied to no single Sefer. Unknown values mean no filter.
  const subjects = subjectOrder(lib.projection).filter((c) => all.some((x) => x.subject === c));
  const wanted = first(sp.subject);
  const subjectFilter = wanted === "general" ? "general" : (subjects.find((c) => c !== null && subjectSlug(c) === wanted) ?? null);
  const matchedRows = subjectFilter === null ? all : all.filter((x) => (subjectFilter === "general" ? x.subject === null : x.subject === subjectFilter));
  const matched = matchedRows.map((x) => x.resource);
  const rows = matchedRows.slice(0, limit);
  const list = rows.map((x) => x.resource);
  // Hebrew-first name of the one Sefer a resource belongs to; none for resources tied to several or to no single Sefer.
  const workById = new Map(lib.projection.works.map((w) => [w.id, w]));
  const seferKicker = (r: (typeof list)[number]) => {
    const w = r.associations.length === 1 ? workById.get(r.associations[0].workId) : undefined;
    return w?.hebrewTitle ? w.hebrewTitle : undefined;
  };
  const subjectKey = (c: string | null) => (c === null ? "general" : subjectSlug(c));
  const qs = (o: { format?: string; scope?: string; subject?: string; limit?: number }) => {
    const p = new URLSearchParams();
    const f = o.format ?? (format === "all" ? "" : format);
    const s = o.scope ?? scope;
    if (f && f !== "all") p.set("format", f);
    if (s === "standalone") p.set("scope", s);
    const sub = o.subject ?? (subjectFilter === null ? "" : subjectFilter === "general" ? "general" : subjectSlug(subjectFilter));
    if (sub) p.set("subject", sub);
    if (o.limit) p.set("limit", String(o.limit));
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
    `inline-flex min-h-11 items-center rounded-full border px-4 text-[14.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${
      active ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#d9dee6] bg-white text-[#1b2430]"
    }`;

  return (
    <div className="library-parchment pb-16">
      <section className="library-pattern pb-12 pt-8 text-white">
        <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
          <nav aria-label="breadcrumb" className="text-[14.5px] text-[#9fc2ee]">
            <Link href="/library" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8cd8a]">
              {t("crumbLib")}
            </Link>
          </nav>
          <h1 className="mt-4 text-center font-serif text-5xl sm:text-6xl">{t("browseH")}</h1>
          <Ornament className="mt-4" />
          {t.has("browseLede") ? <p className="mx-auto mt-3 max-w-2xl text-center text-[17px] text-slate-200">{t("browseLede")}</p> : null}
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
        <Link
          href="/library"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full border border-[#0e2445] bg-white px-5 font-semibold text-[#0e2445] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
        >
          <span aria-hidden="true" className="rtl:rotate-180">‹</span>
          {t("crumbLib")}
        </Link>
        <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label={t("filters")}>
          {(
            [
              ["all", "fAll"],
              ["text", "fRead"],
              ["audio", "fListen"],
              ["video", "fWatch"],
            ] as const
          ).map(([value, label]) => {
            const inner = (
              <>
                {value !== "all" ? <FormatIcon format={value} className="me-2 h-4 w-4" /> : null}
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

        {subjects.length > 1 ? (
          <div dir="rtl" className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={t("subjectsH")}>
            <Link href={`/library/resources${qs({ subject: "" })}`} aria-current={subjectFilter === null ? "true" : undefined} className={chip(subjectFilter === null)}>
              {t("fAll")}
            </Link>
            {subjects.map((c) => (
              <Link key={subjectKey(c)} href={`/library/resources${qs({ subject: subjectKey(c) })}`} aria-current={subjectFilter === c ? "true" : undefined} className={chip(subjectFilter === c)}>
                {c === null ? t("browseStandalone") : libraryCategory(locale, c)}
              </Link>
            ))}
          </div>
        ) : null}

        <nav aria-label="breadcrumb" className="mt-6 flex flex-wrap items-center gap-x-2 text-[14px] text-[#55657c]">
          <Link href="/library" className="inline-flex min-h-11 items-center underline-offset-2 hover:underline">
            {t("crumbLib")}
          </Link>
          {subjectFilter !== null ? (
            <>
              <span aria-hidden="true">›</span>
              <span aria-current="page">{subjectFilter === "general" ? t("browseStandalone") : libraryCategory(locale, subjectFilter)}</span>
            </>
          ) : null}
        </nav>
        <h2 className="font-serif text-2xl text-[#0e2445]">{t("resCount", { count: matched.length })}</h2>
        {groups.map((g, gi) => (
          <section key={g.subject ?? "general"} className={gi === 0 ? "mt-4" : "mt-10"}>
            <h3 className="font-serif text-3xl text-[#0e2445]">
              {g.subject === null ? t("browseStandalone") : libraryCategory(locale, g.subject)}
            </h3>
            <Ornament variant="rule" className="mt-2" />
            <ul dir="rtl" className={`mt-4 ${resourceRowClass(g.rows.length)}`}>
              {g.rows.map(({ resource: r }) => (
                <ResultCard key={r.id} item={{ resource: r, association: browseAssociation(r), relevance: "discovery" }} t={t} showBadge={false} hebrew={seferKicker(r)} work={workById.get(browseAssociation(r).workId)} locale={locale} />
              ))}
            </ul>
          </section>
        ))}
        <p className="mt-6 text-[14.5px] text-slate-600">{t("showing", { shown: list.length, total: matched.length })}</p>
        {matched.length > list.length ? (
          <Link
            href={`/library/resources${qs({ limit: limit + PAGE })}`}
            className="mt-3 inline-flex min-h-11 items-center rounded-full border border-[#0e2445] bg-white px-6 font-semibold text-[#0e2445] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
          >
            {t("more")}
          </Link>
        ) : null}

        <p className="mt-12 border-t border-[rgba(196,143,42,.42)] pt-5 text-[14px] text-slate-600">{t("disc")}</p>
      </div>
    </div>
  );
}
