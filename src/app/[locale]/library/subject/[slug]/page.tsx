import { seferGridClass } from "@/lib/library/grid";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import BilingualTitle from "@/components/library/BilingualTitle";
import { libraryCategory, libraryCollection, libraryCopy, libraryMetaCopy } from "@/lib/library/copy";
import { loadLibrary, workSlug } from "@/lib/library/data";
import { searchWorks, MAX_QUERY } from "@/lib/library/search";
import { groupByCollection, shortWorkTitles, subjectSlug } from "@/lib/library/view";
import { pageMetadata } from "@/lib/seo";

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<{ q?: string | string[]; limit?: string | string[] }>;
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
    noindex: Boolean(first(sp.q) || first(sp.limit)),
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
  const limit = Math.min(Math.max(Number(first(sp.limit)) || PAGE, PAGE), 500);
  const t = libraryCopy(locale);
  const subject = libraryCategory(locale, category);

  const inSubject = lib.projection.works.filter((w) => w.category === category);
  const matched = q
    ? searchWorks(lib.index, q).filter((w) => w.category === category)
    : [...inSubject].sort((a, b) => a.order - b.order);
  const list = matched.slice(0, limit);
  // Searching shows a flat list; browsing groups by Seder, Chumash/Neviim/Kesuvim or Rebbe in canonical order.
  const groups = q ? [{ collection: null as string | null, works: list }] : groupByCollection(list);

  return (
    <div className="bg-[#f7f8fa] pb-16">
      <section className="bg-[#0e2445] py-10 text-white">
        <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
          <nav aria-label="breadcrumb" className="text-[14px] text-slate-300">
            <Link href="/library" className="inline-flex min-h-11 items-center underline-offset-2 hover:underline">
              {t("crumbLib")}
            </Link>
          </nav>
          <h1 className="mt-2 font-serif text-4xl sm:text-5xl">{subject}</h1>
          <p className="mt-2 text-slate-200">{t("sefCount", { count: inSubject.length })}</p>
          <form action={`/${locale}/library/subject/${slug}`} method="get" role="search" className="mt-5 flex max-w-xl gap-2">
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
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
        {list.length === 0 ? (
          <p className="mt-10 text-slate-700">{t("noWorks")}</p>
        ) : (
          <div className="mt-6">
            {groups.map((g, gi) => (
              <section key={g.collection ?? gi} aria-labelledby={g.collection ? `coll-${gi}` : undefined} className={gi === 0 ? "" : "mt-10"}>
                {g.collection ? (
                  <h2 id={`coll-${gi}`} className="mb-4 border-b border-[rgba(196,143,42,.42)] pb-2 font-serif text-2xl text-[#0e2445]">
                    {libraryCollection(locale, g.collection)}
                  </h2>
                ) : null}
                <ul dir="rtl" className={`grid gap-4 ${seferGridClass(g.works.length)}`}>
            {g.works.map((w) => {
              const titles = shortWorkTitles(w);
              return (
                <li key={w.id}>
                  <Link
                    href={`/library/${workSlug(w)}`}
                    dir={locale === "he" ? "rtl" : "ltr"}
                    className="block h-full rounded-2xl border-[1.5px] border-[#c48f2a] bg-white px-4 py-5 text-center shadow-[0_6px_18px_rgba(14,36,69,.10)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                  >
                    <BilingualTitle hebrewOnly={locale === "he"} primary={titles.primary} secondary={titles.secondary} primaryClass="font-serif text-[28px] font-bold leading-tight text-[#0e2445]" secondaryClass="text-[15px] text-[#55657c]" />
                  </Link>
                </li>
              );
            })}
                </ul>
              </section>
            ))}
          </div>
        )}
        <p className="mt-6 text-[14.5px] text-slate-600">{t("showing", { shown: list.length, total: matched.length })}</p>
        {matched.length > list.length ? (
          <Link
            href={`/library/subject/${slug}?${new URLSearchParams({ ...(q ? { q } : {}), limit: String(limit + PAGE) })}`}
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
