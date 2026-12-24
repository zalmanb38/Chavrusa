import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import EndorsementLetter from "@/components/EndorsementLetter";
import { getPublishedEndorsements, localize } from "@/lib/endorsements/registry";
import { metaFor } from "@/lib/page-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return metaFor(locale, "endorsements", "/endorsements");
}

/**
 * Full endorsements. With nothing published this is a 404 — never an empty
 * shell. The layout takes any number of entries, with or without a full
 * letter or photograph.
 */
export default async function EndorsementsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const entries = getPublishedEndorsements();
  if (entries.length === 0) notFound();

  const t = await getTranslations("Endorsements");

  return (
    <div className="mx-auto w-full max-w-[1240px] px-6 pt-10 pb-16 sm:px-14">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="text-[12px] font-semibold tracking-[0.22em] text-brass-deep uppercase">
          {t("kicker")}
        </span>
        <h1 className="text-[2.125rem] leading-[1.1] font-semibold text-[var(--heading)] sm:text-[2.75rem]">
          {t("heading")}
        </h1>
        <span className="royal-rule" aria-hidden="true"><i /></span>
      </div>

      {entries.length > 1 && (
        <nav aria-label={t("heading")} className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[15px]">
          {entries.map((e) => (
            <a key={e.id} href={`#${e.id}`} className="text-slate-600 underline hover:text-brass">
              {e.name}
            </a>
          ))}
        </nav>
      )}

      <div className="mt-10 flex flex-col gap-20">
        {entries.map((e) => (
          <EndorsementLetter key={e.id} item={localize(e, locale)} />
        ))}
      </div>
    </div>
  );
}
