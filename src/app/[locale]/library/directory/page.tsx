import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import BackLinks from "@/components/library/BackLinks";
import DirectoryList from "@/components/library/DirectoryList";
import { libraryCopy, libraryMetaCopy } from "@/lib/library/copy";
import { loadLibrary } from "@/lib/library/data";
import { visibleDirectory, type DirectoryEntry } from "@/lib/library/directory";
import { pageMetadata } from "@/lib/seo";
import directory from "@/content/library/directory.json";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!loadLibrary()) return {};
  const t = libraryMetaCopy(locale);
  return pageMetadata({ locale, path: "/library/directory", title: t("directoryTitle"), description: t("directoryDescription") });
}

export default async function DirectoryPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!loadLibrary()) notFound();
  const t = libraryCopy(locale);
  const entries = visibleDirectory(directory.entries as DirectoryEntry[]);
  const kinds = Object.fromEntries((["website", "app", "teacher", "program", "organization"] as const).map((k) => [k, t(`dirK${k}`)]));
  return (
    <div className="library-parchment pb-16">
      <section className="library-pattern border-b-2 border-[#c48f2a] py-3 text-white">
        <div className="mx-auto max-w-6xl px-6 sm:px-10 lg:px-14">
          <h1 className="text-center font-serif text-3xl">{t("dirH")}</h1>
          <BackLinks tone="dark" align="center" label="breadcrumb" className="mt-2" items={[{ href: "/library", label: t("crumbLib") }]} />
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-6 pt-6 sm:px-10 lg:px-14">
        <DirectoryList entries={entries} locale={locale} labels={{ kinds, partner: t("dirPartner"), opens: t("opens"), sr: t("sr"), headingLevel: "h2" }} />
        <p className="mt-8 border-t border-[rgba(196,143,42,.42)] pt-4 text-[14px] text-slate-600">{t("disc")}</p>
      </div>
    </div>
  );
}
