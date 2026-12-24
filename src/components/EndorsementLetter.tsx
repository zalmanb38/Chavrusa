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
  const { entry, excerpt, letter, shownInOriginal, textLanguage } = item;
  const dir = isRtl(textLanguage) ? "rtl" : "ltr";
  const byline = [entry.title, entry.affiliation].filter(Boolean).join(" · ");

  return (
    <article id={entry.id} aria-labelledby={`${entry.id}-name`} className="scroll-mt-24">
      <header className="flex flex-col items-center gap-2 text-center">
        {entry.photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={entry.photo.src}
            alt={entry.photo.alt}
            width={112}
            height={112}
            className="size-28 rounded-full border-2 border-brass object-cover"
          />
        )}
        <h2 id={`${entry.id}-name`} className="text-[26px] font-semibold text-[var(--heading)]">
          {entry.name}
        </h2>
        {byline && <p className="text-[15px] text-muted">{byline}</p>}
        <span className="royal-rule mt-1" aria-hidden="true"><i /></span>
      </header>

      {/* Pull quote: the same approved excerpt the homepage uses. */}
      <blockquote
        lang={textLanguage}
        dir={dir}
        className="mx-auto mt-6 max-w-[40rem] text-center text-[1.35rem] leading-[1.5] text-balance text-[var(--heading)] italic"
      >
        <span aria-hidden className="text-brass">“</span>
        {excerpt}
        <span aria-hidden className="text-brass">”</span>
      </blockquote>

      {letter && (
        <div className="mx-auto mt-8 max-w-[44rem]">
          {shownInOriginal && (
            <p className="mb-3 text-center text-[13.5px] text-muted">{t("shownInOriginal")}</p>
          )}
          <div
            lang={textLanguage}
            dir={dir}
            className="royal-card px-6 py-8 text-[17px] leading-[1.75] sm:px-12 sm:py-12"
          >
            {letter.opening && (
              <p className="mb-6 text-[15px] font-semibold tracking-wide text-brass-deep">
                {letter.opening}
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
                <p key={i} className="text-[1.15rem] font-semibold text-[var(--heading)]">{line}</p>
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
