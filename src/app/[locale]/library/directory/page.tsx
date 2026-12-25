import type { Metadata } from "next";
import SectionRule from "@/components/library/SectionRule";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import BackLinks from "@/components/library/BackLinks";
import DirectoryList from "@/components/library/DirectoryList";
import { Link } from "@/i18n/navigation";
import { libraryCategory, libraryCopy, libraryMetaCopy } from "@/lib/library/copy";
import { loadLibrary } from "@/lib/library/data";
import { DIRECTORY_KINDS, groupBySubject, visibleDirectory, type DirectoryEntry, type DirectoryKind } from "@/lib/library/directory";
import { pageMetadata } from "@/lib/seo";
import directory from "@/content/library/directory.json";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ kind?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!loadLibrary()) return {};
  const t = libraryMetaCopy(locale);
  return pageMetadata({ locale, path: "/library/directory", title: t("directoryTitle"), description: t("directoryDescription") });
}

export default async function DirectoryPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!loadLibrary()) notFound();
  const sp = await searchParams;
  const wanted = Array.isArray(sp.kind) ? sp.kind[0] : sp.kind;
  const kind = DIRECTORY_KINDS.find((k) => k === wanted) ?? null;
  const t = libraryCopy(locale);
  const all = visibleDirectory(directory.entries as DirectoryEntry[]);
  const present = DIRECTORY_KINDS.filter((k) => all.some((e) => e.kind === k));
  const shown = kind ? all.filter((e) => e.kind === kind) : all;
  const groups = groupBySubject(shown);
  const chip = (on: boolean) =>
    `inline-flex min-h-11 items-center rounded-full border px-4 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${on ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#0e2445] bg-white text-[#0e2445]"}`;
  const href = (k: DirectoryKind | null) => (k ? `/library/directory?kind=${k}` : "/library/directory");
  return (
    <div className="library-parchment pb-16">
      <section className="library-pattern border-b-2 border-[#c48f2a] py-3 text-white">
        <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
          <h1 className="text-center font-serif text-3xl">{t("dirH")}</h1>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-6 pt-3 sm:px-10 lg:px-14">
        <BackLinks label="breadcrumb" items={[{ href: "/library", label: t("crumbLib") }]} />
        <nav aria-label={t("filters")} className="mt-4 flex flex-wrap gap-2">
          <Link href={href(null)} aria-current={kind === null ? "true" : undefined} className={chip(kind === null)}>{t("fAll")}</Link>
          {present.map((k) => (
            <Link key={k} href={href(k)} aria-current={kind === k ? "true" : undefined} className={chip(kind === k)}>{t(`dirK${k}`)}</Link>
          ))}
        </nav>
        <div className="mt-6 space-y-8">
          {groups.map((g) => (
            <section key={g.subject ?? "general"} aria-labelledby={`dirs-${g.subject ?? "general"}`}>
              <div className="flex items-center"><SectionRule id={`dirs-${g.subject ?? "general"}`} title={g.subject ? libraryCategory(locale, g.subject) : t("dirGeneral")} /></div>
              <div className="mt-3">
                <DirectoryList entries={g.entries} locale={locale} flat labels={{ kinds: {}, actions: { website: t("dirAWebsite"), app: t("dirAApp"), teacher: t("dirATeacher") }, partner: t("dirPartner"), opens: t("opens"), sr: t("sr"), headingLevel: "h3" }} />
              </div>
            </section>
          ))}
        </div>
        <p className="mt-8 border-t border-[rgba(196,143,42,.42)] pt-4 text-[14px] text-slate-600">{t("disc")}</p>
      </div>
    </div>
  );
}
