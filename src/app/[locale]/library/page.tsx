import type { Metadata } from "next";
import SectionRule from "@/components/library/SectionRule";
import { notFound, redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import BilingualTitle from "@/components/library/BilingualTitle";
import { TORAH_ORDER_DIR } from "@/lib/library/direction";
import { FormatIcon } from "@/components/library/ResultCard";
import { languagesOf } from "@/lib/library/language";
import { browseCounts } from "@/lib/library/browse";
import { libraryCategory, libraryCopy, libraryMetaCopy } from "@/lib/library/copy";
import { loadLibrary, workSlug } from "@/lib/library/data";
import { dafKey } from "@/lib/library/reference";
import { normalizeTitle, searchWithReference, searchWorks, MAX_QUERY } from "@/lib/library/search";
import { SUPPLEMENTARY_SUBJECTS, hostOf, languageName, sortSubjects, subjectSlug, workTitles } from "@/lib/library/view";
import { pageMetadata } from "@/lib/seo";

// The library is switched off unless it has been released (or is being
// tested privately on a non-production build). Off means it does not exist:
// 404, no metadata, nothing indexed.
type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!loadLibrary()) return {};
  const sp = await searchParams;
  const t = libraryMetaCopy(locale);
  return pageMetadata({
    locale,
    path: "/library",
    title: t("libraryTitle"),
    description: t("libraryDescription"),
    // Searches and category views are transient: canonical stays on the home.
    noindex: Boolean(first(sp.q)),
  });
}

export default async function LibraryHome({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const lib = loadLibrary();
  if (!lib) notFound();

  const sp = await searchParams;
  const q = (first(sp.q) ?? "").slice(0, MAX_QUERY).trim();
  const t = libraryCopy(locale);

  const found = q ? searchWithReference(lib.index, q) : null;
  if (q && found) {
    if (found.reference) {
      const { work, parsed, raw } = found.reference;
      const ref =
        parsed.kind === "daf"
          ? dafKey(parsed.daf, parsed.amud)
          : parsed.kind === "ambiguous-daf"
            ? String(parsed.daf)
            : parsed.kind === "perek" && work.scheme === "numeric"
              ? String(parsed.perek)
              : raw;
      redirect(`/${locale}/library/${workSlug(work)}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`);
    }
  }

  const categories = sortSubjects([...new Set(lib.projection.works.map((w) => w.category))]);
  const primary = categories.filter((c) => !SUPPLEMENTARY_SUBJECTS.includes(c));
  const supplementary = categories.filter((c) => SUPPLEMENTARY_SUBJECTS.includes(c));
  const counts = new Map<string, number>();
  for (const w of lib.projection.works) counts.set(w.category, (counts.get(w.category) ?? 0) + 1);

  const shown = q ? searchWorks(lib.index, q) : [];
  // Resources are found by their own titles, grouped apart from sefarim.
  const nq = normalizeTitle(q);
  const resourceHits = nq
    ? lib.projection.resources
        .filter((r) => nq.split(" ").every((tok) => normalizeTitle(r.title).includes(tok)))
        .slice(0, 12)
    : [];

  // Matching Sefarim grouped by subject. Groups and rows keep the search ranking (exact title and reference first): a group sits where its best match sits.
  const hitGroups: { category: string; works: typeof shown }[] = [];
  for (const w of shown) {
    const g = hitGroups.find((x) => x.category === w.category);
    if (g) g.works.push(w);
    else hitGroups.push({ category: w.category, works: [w] });
  }
  const workById = new Map(lib.projection.works.map((w) => [w.id, w]));
  const hebrewOf = (r: (typeof resourceHits)[number]) => (r.associations.length === 1 ? workById.get(r.associations[0].workId)?.hebrewTitle : undefined);
  const catLabel = (c: string) => libraryCategory(locale, c);
  const ways = browseCounts(lib.projection, "all");
  const shelf = (lib.projection.shelf ?? []).map((id) => lib.projection.works.find((w) => w.id === id)).filter((w): w is NonNullable<typeof w> => Boolean(w));

  const subjectCard = (c: (typeof categories)[number]) => (
              <li key={c}>
                <Link
                  href={`/library/subject/${subjectSlug(c)}`}
                  dir={locale === "he" ? "rtl" : "ltr"}
                  className="flex h-full min-h-[92px] flex-col items-center justify-center rounded-t-[44px] rounded-b-xl border border-[#c48f2a] bg-gradient-to-b from-[#12305c] to-[#0a1a31] px-3 pb-2 pt-3 text-center shadow-[0_4px_12px_rgba(14,36,69,.16)] transition hover:border-[#e8cd8a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                >
                  {locale === "he" ? null : (
                    <span lang="he" dir="rtl" className="font-serif text-[21px] font-semibold leading-tight text-white">
                      {libraryCategory("he", c)}
                    </span>
                  )}
                  <span className={locale === "he" ? "font-serif text-[21px] font-semibold leading-tight text-white" : "font-serif text-[16px] leading-tight text-white"}>{catLabel(c)}</span>
                  <span className="text-[12.5px] text-[#e8cd8a]">{t("sefCount", { count: counts.get(c) ?? 0 })}</span>
                </Link>
              </li>
  );

  return (
    <div className="bg-[#f7f8fa] pb-16">
      <section className="border-b-2 border-[#c48f2a] bg-[#0e2445] px-5 py-3 text-white">
        <div className="mx-auto max-w-4xl text-center">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#e8cd8a]">{t("eyebrow")}</p>
          <h1 className="font-serif text-3xl">{t("h1")}</h1>
          <p className="mx-auto mt-1 max-w-2xl text-[15px] text-slate-200">{t("lede")}</p>
          <form action={`/${locale}/library`} method="get" role="search" className="mx-auto mt-3 flex max-w-2xl flex-col gap-2 sm:flex-row">
            <label htmlFor="library-q" className="sr-only">
              {t("searchLabel")}
            </label>
            <p id="library-q-hint" className="text-[15px] leading-snug text-slate-200 sm:hidden">
              {t("searchPh")}
            </p>
            <input
              id="library-q"
              name="q"
              type="search"
              maxLength={MAX_QUERY}
              defaultValue={q}
              placeholder={t("searchPh")}
              aria-describedby="library-q-hint"
              className="min-h-11 w-full rounded-full border border-[#d9b25f] bg-white px-5 text-[16px] text-[#1b2430] max-sm:placeholder:text-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8cd8a]"
            />
            <button
              type="submit"
              className="min-h-11 shrink-0 rounded-full bg-[#c48f2a] px-8 font-semibold text-[#0a1a31] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {t("searchGo")}
            </button>
          </form>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-5">
        {found?.ambiguous ? (
          <div role="status" className="mt-10 rounded-xl border border-dashed border-[#7a5713] bg-[#fbf3df] p-5">
            <p className="font-semibold text-[#6b4c10]">{t("ambWT")}</p>
            <p className="mt-1 text-[15px] text-[#6b4c10]">{t("ambWB", { q })}</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {found.ambiguous.options.map((o) => (
                <li key={o.work.id}>
                  <Link
                    href={`/library/${workSlug(o.work)}?ref=${encodeURIComponent(o.ref)}`}
                    className="inline-flex min-h-11 items-center rounded-full border border-[#7a5713] bg-white px-5 font-semibold text-[#6b4c10] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                  >
                    <bdi>{locale === "he" ? workTitles(o.work).primary : (workTitles(o.work).secondary ?? workTitles(o.work).primary)}</bdi>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {q ? (
          <section className="mt-10" aria-labelledby="works-h">
            <h2 id="works-h" className="font-serif text-2xl text-[#0e2445]">
              {t("resultsFor", { q })}
            </h2>
            {shown.length === 0 ? (
              <p className="mt-4 text-slate-700">{t("noWorks")}</p>
            ) : (
              <div className="mt-5">
                {hitGroups.map((g, gi) => (
                  <section key={g.category} aria-labelledby={`hit-${gi}`} className={gi === 0 ? "" : "mt-7"}>
                    {hitGroups.length > 1 ? (
                      <h3 id={`hit-${gi}`} className="font-serif text-xl text-[#0e2445]">
                        {catLabel(g.category)} <span className="text-[15px] text-slate-600">· {t("sefCount", { count: g.works.length })}</span>
                      </h3>
                    ) : null}
              <ul dir={TORAH_ORDER_DIR} className="mt-3 flex flex-wrap justify-center gap-3 [&>li]:w-full sm:[&>li]:w-[calc((100%-0.75rem)/2)]">
                {g.works.map((w) => {
                  const titles = workTitles(w);
                  return (
                    <li key={w.id}>
                      <Link
                        href={`/library/${workSlug(w)}`}
                        dir={locale === "he" ? "rtl" : "ltr"}
                        className="block rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-5 shadow-[0_6px_18px_rgba(14,36,69,.09)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                      >
                        <BilingualTitle hebrewOnly={locale === "he"} primary={titles.primary} secondary={titles.secondary} primaryClass="font-serif text-[26px] leading-tight text-[#0e2445]" secondaryClass="text-[16px] text-slate-600" />
                      </Link>
                    </li>
                  );
                })}
              </ul>

                  </section>
                ))}
              </div>
            )}
            {resourceHits.length > 0 ? (
              <>
                <h3 className="mt-8 font-serif text-xl text-[#0e2445]">{t("resRes")}</h3>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {resourceHits.map((r) => (
                    <li key={r.id}>
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-xl border border-[#d9dee6] bg-white px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                      >
                        {r.hebrewTitle ?? hebrewOf(r) ? (
                          <span lang="he" className="mb-0.5 block font-serif text-[22px] leading-tight text-[#0e2445]">
                            {r.hebrewTitle ?? hebrewOf(r)}
                          </span>
                        ) : null}
                        <bdi className={locale === "he" ? "text-[14px] text-slate-600" : "text-[14.5px] italic text-slate-700"}>{r.title}</bdi>
                        <span className="block text-[13.5px] text-slate-600">
                          <span className="flex flex-wrap gap-x-3">
                            <span className="font-semibold">{r.provider}</span>
                            {/* Format and verified languages tell otherwise identical results apart. */}
                            {r.format === "text" || r.format === "audio" || r.format === "video" ? (
                              <span className="inline-flex items-center gap-1">
                                <FormatIcon format={r.format} className="h-3.5 w-3.5" />
                                {t(r.format === "text" ? "fRead" : r.format === "audio" ? "fListen" : "fWatch")}
                              </span>
                            ) : null}
                            {languagesOf(r).length ? (
                              <span>{languagesOf(r).map((c) => (<bdi key={c} className="ms-1 first:ms-0">{languageName(c)}</bdi>))}</span>
                            ) : null}
                            <span>
                              {t("opens")} <bdi dir="ltr">{hostOf(r.url)}</bdi>
                              <span className="sr-only"> ({t("sr")})</span>
                            </span>
                          </span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>
        ) : null}

        <section className="mt-6" aria-labelledby="subjects-h">
          <div className="flex items-center">
            <SectionRule id="subjects-h" title={t("subjectsH")} />
          </div>
          <ul dir={TORAH_ORDER_DIR} className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {primary.map(subjectCard)}
          </ul>
        </section>

        {shelf.length > 0 ? (
          <section className="mt-6" aria-labelledby="shelf-h">
            <div className="flex items-center">
            <SectionRule id="shelf-h" title={t("shelfH")} />
          </div>
            <div className="mt-3 rounded-xl border-b-2 border-[#c48f2a] bg-gradient-to-br from-[#0a1a31] to-[#12305c] p-3 text-white sm:p-4">
            <ul dir={TORAH_ORDER_DIR} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {shelf.map((w) => {
                const titles = workTitles(w);
                return (
                  <li key={w.id}>
                    <Link
                      href={`/library/${workSlug(w)}`}
                      dir={locale === "he" ? "rtl" : "ltr"}
                      className="block h-full rounded-md border border-[#d9b25f] bg-white/5 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8cd8a]"
                    >
                      <BilingualTitle hebrewOnly={locale === "he"} primary={titles.primary} secondary={titles.secondary} primaryClass="font-serif text-[19px] font-semibold leading-tight" secondaryClass="text-[13.5px] text-[#e8cd8a]" />
                    </Link>
                  </li>
                );
              })}
            </ul>
            </div>
          </section>
        ) : null}

        {supplementary.length > 0 ? (
          <nav aria-label={t("supplementaryH")} className="mt-3">
            <ul dir={TORAH_ORDER_DIR} className="flex flex-wrap gap-2">
              {supplementary.map((c) => (
                <li key={c}>
                  <Link
                    href={`/library/subject/${subjectSlug(c)}`}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#c48f2a] bg-white px-4 text-[#0e2445] hover:bg-[#fdf8ec] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                  >
                    {locale === "he" ? null : <span lang="he" dir="rtl" className="font-serif text-[17px] font-semibold">{libraryCategory("he", c)}</span>}
                    <span className={locale === "he" ? "font-serif text-[17px] font-semibold" : "text-[14.5px]"}>{catLabel(c)}</span>
                    <span className="text-[13px] text-slate-600">· {t("sefCount", { count: counts.get(c) ?? 0 })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <section className="mt-6" aria-labelledby="ways-h">
          <div className="flex items-center">
            <SectionRule id="ways-h" title={t("waysH")} />
          </div>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-3">
            {(
              [
                ["text", "fRead", "waysReadD"],
                ["audio", "fListen", "waysListenD"],
                ["video", "fWatch", "waysWatchD"],
              ] as const
            ).map(([fmt, label, desc]) => (
              <li key={fmt}>
                <Link
                  href={`/library/resources?format=${fmt}`}
                  className="flex h-full items-center gap-3 rounded-xl border border-[rgba(196,143,42,.42)] bg-white px-4 py-3 shadow-[0_2px_8px_rgba(14,36,69,.07)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                >
                  <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0e2445] text-[#e8cd8a]">
                    <FormatIcon format={fmt} className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="block font-serif text-[19px] leading-tight text-[#0e2445]">{t(label)}</span>
                    <span className="block text-[14px] leading-snug text-slate-700">{t(desc)}</span>
                    <span className="block text-[13.5px] text-slate-600">{t("resCount", { count: ways[fmt] })}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-6" aria-label={t("dirH")}>
          <Link
            href="/library/directory"
            className="flex items-center gap-3 rounded-xl border border-[#c48f2a] bg-gradient-to-b from-white to-[#fdf8ec] px-4 py-3 shadow-[0_2px_8px_rgba(14,36,69,.07)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] sm:max-w-xl"
          >
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0e2445] text-[#e8cd8a]">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" /></svg>
            </span>
            <span>
              <span className="block font-serif text-[19px] leading-tight text-[#0e2445]">{t("dirH")}</span>
              <span className="block text-[14px] leading-snug text-slate-700">{t("dirD")}</span>
            </span>
          </Link>
        </section>

        {lib.projection.pathways && lib.projection.pathways.length > 0 ? (
          <section className="mt-6" aria-labelledby="pathways-h">
            <div className="flex items-center">
            <SectionRule id="pathways-h" title={t("pathwaysH")} />
          </div>
            <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {lib.projection.pathways.map((pw) => (
                <li key={pw.id}>
                  <Link
                    href={`/library/pathway/${pw.id}`}
                    className="block min-h-11 rounded-xl border border-[rgba(196,143,42,.42)] bg-white px-4 py-3 font-serif text-[19px] text-[#0e2445] shadow-[0_2px_8px_rgba(14,36,69,.07)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                  >
                    <bdi>{locale === "he" && pw.hebrewTitle ? pw.hebrewTitle : pw.title}</bdi>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <Link
          href="/library/resources"
          className="mt-5 inline-flex min-h-11 items-center rounded-full border border-[#0e2445] bg-white px-6 font-semibold text-[#0e2445] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
        >
          {t("browseH")}
        </Link>

        <p className="mt-8 border-t border-[rgba(196,143,42,.42)] pt-4 text-[14px] text-slate-600">{t("disc")}</p>
      </div>
    </div>
  );
}
