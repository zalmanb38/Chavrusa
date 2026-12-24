import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { isRtl } from "@/i18n/routing";
import type { LocalizedEndorsement } from "@/lib/endorsements/registry";

/**
 * Homepage endorsement, two concepts (the owner picks one before launch):
 *  - "compact":   one centred quotation between hairlines.
 *  - "editorial": a letter-paper panel — heading column, pull quote, attribution.
 * The excerpt is shown in the language it was written in (and marked with
 * lang/dir), so a Hebrew page quotes the original English rather than an
 * unreviewed translation.
 */
export default async function EndorsementHome({
  item,
  variant,
}: {
  item: LocalizedEndorsement;
  variant: "compact" | "editorial";
}) {
  const t = await getTranslations("Endorsements");
  const { entry, excerpt, textLanguage } = item;
  const quoteDir = isRtl(textLanguage) ? "rtl" : "ltr";
  const attribution = [entry.name, entry.title].filter(Boolean).join(", ");
  const href = { pathname: "/endorsements" as const, hash: entry.id };

  const readFull = (
    <Link
      href={href}
      className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-brass px-6 text-[15px] font-semibold text-[var(--heading)] hover:bg-brass hover:text-slate-900"
    >
      {t("readFull")}
      <span aria-hidden className="rtl:rotate-180">→</span>
    </Link>
  );

  if (variant === "compact") {
    return (
      <section
        aria-labelledby="endorse-h"
        className="mx-auto w-full max-w-[1240px] px-6 pb-12 sm:px-14"
      >
        <div className="flex flex-col items-center gap-3 pt-6 text-center">
          <h2 id="endorse-h" className="text-[28px] font-semibold text-[var(--heading)]">
            {t("heading")}
          </h2>
          <span className="royal-rule" aria-hidden="true"><i /></span>
        </div>
        <figure className="mx-auto mt-6 flex max-w-[44rem] flex-col items-center gap-4 text-center">
          <blockquote lang={textLanguage} dir={quoteDir}>
            <p className="text-[1.45rem] leading-[1.5] text-balance text-[var(--heading)] italic sm:text-[1.75rem]">
              <span aria-hidden className="text-brass">“</span>
              {excerpt}
              <span aria-hidden className="text-brass">”</span>
            </p>
          </blockquote>
          <figcaption className="text-[15px] tracking-wide text-brass-deep">
            <span aria-hidden>— </span>{attribution}
          </figcaption>
          {readFull}
        </figure>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="endorse-h"
      className="mx-auto w-full max-w-[1240px] px-6 pb-12 sm:px-14"
    >
      <div className="royal-card relative grid gap-6 overflow-hidden px-6 py-8 sm:px-12 sm:py-12 lg:grid-cols-[0.8fr_1.6fr] lg:gap-14">
        <div className="flex flex-col justify-center gap-3 ">
          <span className="text-[12px] font-semibold tracking-[0.22em] text-brass-deep uppercase">
            {t("kicker")}
          </span>
          <h2 id="endorse-h" className="text-[30px] leading-[1.15] font-semibold text-balance text-[var(--heading)] sm:text-[34px]">
            {t("heading")}
          </h2>
          <span className="royal-rule-start" aria-hidden="true"><i /></span>
        </div>
        <figure className="flex flex-col gap-5 lg:border-s lg:border-brass lg:ps-14">
          <span aria-hidden dir={quoteDir} className="text-[72px] leading-[0.6] text-brass select-none">“</span>
          <blockquote lang={textLanguage} dir={quoteDir}>
            <p className="text-[1.5rem] leading-[1.45] text-[var(--heading)] sm:text-[1.9rem]">
              {excerpt}
            </p>
          </blockquote>
          <figcaption dir={quoteDir} className="flex flex-col gap-0.5 border-t border-brass-tint/70 pt-4">
            <span className="text-[17px] font-semibold text-[var(--heading)]">{entry.name}</span>
            {entry.title && <span className="text-[14.5px] text-muted">{entry.title}</span>}
            {entry.affiliation && <span className="text-[14.5px] text-muted">{entry.affiliation}</span>}
          </figcaption>
          <div>{readFull}</div>
        </figure>
      </div>
    </section>
  );
}
