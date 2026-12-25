import { getTranslations } from "next-intl/server";
import { isRtl } from "@/i18n/routing";
import type { LocalizedEndorsement } from "@/lib/endorsements/registry";

/**
 * One full endorsement on /endorsements. The letter is typeset exactly as
 * supplied — opening line, paragraphs, closing, typed signature — and sits
 * in its own language direction regardless of the page's.
 */
export default async function EndorsementLetter({ item }: { item: LocalizedEndorsement }) {
  const t = await getTranslations("Endorsements");
  const { entry, letter, shownInOriginal, textLanguage } = item;
  const dir = isRtl(textLanguage) ? "rtl" : "ltr";

  return (
    <article id={entry.id} aria-labelledby={`${entry.id}-name`} className="scroll-mt-24">
      {letter && (
        <div className="mx-auto max-w-[44rem]">
          {shownInOriginal && (
            <p className="mb-3 text-center text-[13.5px] text-muted">{t("shownInOriginal")}</p>
          )}
          <div
            lang={textLanguage}
            dir={dir}
            className="royal-card px-6 py-8 text-[17px] leading-[1.75] sm:px-12 sm:py-12"
          >
            {letter.opening && (
              // At the top left of the sheet, as a letter is written, whatever the page direction.
              <p dir="ltr" className="mb-6 text-left text-[17px] font-semibold text-brass-deep">
                <bdi lang={/[\u0590-\u05FF]/.test(letter.opening) ? "he" : undefined}>{letter.opening}</bdi>
              </p>
            )}
            <div className="flex flex-col gap-5">
              {letter.paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            <div className="mt-8 flex flex-col gap-1">
              {letter.closing && <p>{letter.closing}</p>}
              {letter.signature.map((line, i) => (
                <p key={i} {...(i === 0 ? { id: `${entry.id}-name` } : {})} className={i === 0 ? "text-[1.15rem] font-semibold text-[var(--heading)]" : "text-[15px] text-muted"}>{line}</p>
              ))}
            </div>
          </div>
          {entry.original && (
            <p className="mt-4 text-center">
              <a
                href={entry.original.href}
                className="text-[14.5px] text-slate-600 underline hover:text-brass"
              >
                {entry.original.label ?? t("originalLetter")}
              </a>
            </p>
          )}
        </div>
      )}
    </article>
  );
}
