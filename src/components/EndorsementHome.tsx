import { getTranslations } from "next-intl/server";
import LinkedName from "@/components/LinkedName";
import { Link } from "@/i18n/navigation";
import { isRtl } from "@/i18n/routing";
import type { LocalizedEndorsement } from "@/lib/endorsements/registry";

/**
 * Homepage endorsement: one centred quotation (the owner's choice, concept A).
 * The excerpt is shown in the language it was written in (and marked with
 * lang/dir), so a Hebrew page quotes the original English rather than an
 * unreviewed translation.
 */
export default async function EndorsementHome({
  item,
}: {
  item: LocalizedEndorsement;
}) {
  const t = await getTranslations("Endorsements");
  const { entry, excerpt, textLanguage } = item;
  const quoteDir = isRtl(textLanguage) ? "rtl" : "ltr";
  const href = { pathname: "/endorsements" as const, hash: entry.id };

  const readFull = (
    <Link
      href={href}
      className="inline-flex min-h-[44px] items-center gap-2 px-2 text-[15px] font-semibold text-[var(--heading)] underline underline-offset-4 hover:text-brass"
    >
      {t("readFull")}
      <span aria-hidden className="rtl:rotate-180">→</span>
    </Link>
  );

  return (
      <section
        aria-labelledby="endorse-h"
        className="endorse-band mb-8 w-full border-y border-brass/40 px-6 py-5 sm:px-14"
      >
        <div className="flex flex-col items-center text-center">
          <h2 id="endorse-h" className="text-[28px] font-semibold text-[var(--heading)]">
            {t("heading")}
          </h2>
        </div>
        <figure className="mx-auto mt-2 flex max-w-[44rem] flex-col items-center gap-1.5 text-center">
          <blockquote lang={textLanguage} dir={quoteDir}>
            <p className="text-[1.45rem] leading-[1.5] text-balance text-[var(--heading)] italic sm:text-[1.75rem]">
              <span aria-hidden className="text-brass">“</span>
              {excerpt}
              <span aria-hidden className="text-brass">”</span>
            </p>
          </blockquote>
          <figcaption dir={quoteDir} className="text-[15px] tracking-wide text-brass-deep">
            <span className="block text-[19px] font-bold">{entry.name}</span>
            {entry.title && (
              <span className="block text-[14px] text-muted">
                <LinkedName text={entry.title} link={entry.link} />
              </span>
            )}
          </figcaption>
          {readFull}
        </figure>
      </section>
  );
}
