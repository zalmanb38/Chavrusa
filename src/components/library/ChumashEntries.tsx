import { TORAH_ORDER_DIR } from "@/lib/library/direction";
import BilingualTitle from "@/components/library/BilingualTitle";
import { Link } from "@/i18n/navigation";
import { learningTitle, type LearningEntry } from "@/lib/library/learning";
import { shortWorkTitles, workSlug } from "@/lib/library/view";
import type { Work } from "@/lib/library/types";

const ARCH =
  "flex h-full min-h-[112px] flex-col items-center justify-center rounded-t-[48px] rounded-b-xl border border-[#c48f2a] bg-gradient-to-b from-[#12305c] to-[#0a1a31] px-2 pb-3 pt-5 text-center shadow-[0_4px_12px_rgba(14,36,69,.16)] transition hover:border-[#e8cd8a] hover:shadow-[0_6px_16px_rgba(14,36,69,.26)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";

const ExternalMark = ({ className }: { className: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </svg>
);

/**
 * The Chumash shelf: five real Chumashim plus Weekly Parsha (a separate learning entry, never a Sefer) as six equal arches in two
 * right-to-left rows of three, then three cream and gold learning cards. When the learning entries are not visible the five
 * Chumashim keep their ordinary arch row, so nothing unapproved ever appears.
 */
export default function ChumashEntries({ works, entries, locale, opens, sr }: { works: Work[]; entries: LearningEntry[]; locale: string; opens: string; sr: string }) {
  const parsha = entries.find((e) => e.kind === "weeklyParsha");
  const cards = (["shnayimMikra", "haftaros", "learnTrop"] as const).map((k) => entries.find((e) => e.kind === k)).filter((e): e is LearningEntry => Boolean(e));
  return (
    <>
      <ul dir={TORAH_ORDER_DIR} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {works.map((w) => {
          const titles = shortWorkTitles(w);
          return (
            <li key={w.id}>
              <Link href={`/library/${workSlug(w)}`} dir={locale === "he" ? "rtl" : "ltr"} className={ARCH}>
                <BilingualTitle hebrewOnly={locale === "he"} primary={titles.primary} secondary={titles.secondary} primaryClass="font-serif text-[21px] font-bold leading-tight text-white" secondaryClass="text-[13px] text-[#e8cd8a]" />
              </Link>
            </li>
          );
        })}
      </ul>
      {cards.length > 0 || parsha ? (
        // Each card is as wide as a Chumash arch above; the three learning cards are also shorter (owner, 25 December).
        <ul dir={TORAH_ORDER_DIR} className="mt-3 flex flex-wrap items-center justify-center gap-3 [&>li]:w-[calc((100%-0.75rem)/2)] sm:[&>li]:w-[calc((100%-2.25rem)/4)] lg:[&>li]:w-[calc((100%-3rem)/5)]">
        {parsha ? (
          <li>
            <a href={parsha.url} target="_blank" rel="noopener noreferrer" dir={locale === "he" ? "rtl" : "ltr"} className={ARCH}>
              <BilingualTitle hebrewOnly={locale === "he"} primary={learningTitle(parsha, locale).primary} secondary={learningTitle(parsha, locale).secondary} primaryClass="font-serif text-[21px] font-bold leading-tight text-white" secondaryClass="text-[13px] text-[#e8cd8a]" />
              <span className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-slate-200">
                {parsha.provider}
                <ExternalMark className="h-3 w-3" />
              </span>
              <span className="sr-only">{opens} {new URL(parsha.url).host} ({sr})</span>
            </a>
          </li>
        ) : null}
          {cards.map((e) => {
            const t = learningTitle(e, locale);
            return (
              <li key={e.id}>
                <a
                  href={e.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  dir={locale === "he" ? "rtl" : "ltr"}
                  className="flex min-h-[92px] flex-col items-center justify-center rounded-xl border border-[#c48f2a] bg-gradient-to-b from-white to-[#fdf8ec] px-2 py-2 text-center shadow-[0_6px_18px_rgba(14,36,69,.10)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(14,36,69,.18)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                >
                  <span lang="he" className="font-serif text-[16px] font-bold leading-tight text-[#0e2445]">{t.primary}</span>
                  {t.secondary ? <bdi className="mt-0.5 text-[13px] font-semibold leading-tight text-[#1b2430]">{t.secondary}</bdi> : null}
                  <span className="mt-1 inline-flex items-center gap-1.5 text-[12px] text-[#55657c]">
                    {e.provider}
                    <ExternalMark className="h-3 w-3" />
                  </span>
                  <span className="sr-only">{opens} {new URL(e.url).host} ({sr})</span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : null}
    </>
  );
}
