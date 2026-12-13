import BilingualTitle from "@/components/library/BilingualTitle";
import { Link } from "@/i18n/navigation";
import { learningTitle, type LearningEntry } from "@/lib/library/learning";
import { shortWorkTitles, workSlug } from "@/lib/library/view";
import type { Work } from "@/lib/library/types";

const ARCH =
  "flex h-full min-h-40 flex-col items-center justify-center rounded-t-[64px] rounded-b-2xl border-[1.5px] border-[#c48f2a] bg-gradient-to-b from-[#12305c] to-[#0a1a31] px-4 pb-6 pt-9 text-center shadow-[0_8px_22px_rgba(14,36,69,.18)] transition hover:border-[#e8cd8a] hover:shadow-[0_10px_26px_rgba(14,36,69,.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";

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
      <ul dir="rtl" className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3">
        {works.map((w) => {
          const titles = shortWorkTitles(w);
          return (
            <li key={w.id}>
              <Link href={`/library/${workSlug(w)}`} dir={locale === "he" ? "rtl" : "ltr"} className={ARCH}>
                <BilingualTitle hebrewOnly={locale === "he"} primary={titles.primary} secondary={titles.secondary} primaryClass="font-serif text-[28px] font-bold leading-tight text-white" secondaryClass="text-[15px] text-[#e8cd8a]" />
              </Link>
            </li>
          );
        })}
        {parsha ? (
          <li>
            <a href={parsha.url} target="_blank" rel="noopener noreferrer" dir={locale === "he" ? "rtl" : "ltr"} className={ARCH}>
              <BilingualTitle hebrewOnly={locale === "he"} primary={learningTitle(parsha, locale).primary} secondary={learningTitle(parsha, locale).secondary} primaryClass="font-serif text-[28px] font-bold leading-tight text-white" secondaryClass="text-[15px] text-[#e8cd8a]" />
              <span className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-slate-200">
                {parsha.provider}
                <ExternalMark className="h-3 w-3" />
              </span>
              <span className="sr-only">{opens} {new URL(parsha.url).host} ({sr})</span>
            </a>
          </li>
        ) : null}
      </ul>
      {cards.length > 0 ? (
        <ul dir="rtl" className="mt-6 grid gap-4 sm:grid-cols-3">
          {cards.map((e) => {
            const t = learningTitle(e, locale);
            return (
              <li key={e.id}>
                <a
                  href={e.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  dir={locale === "he" ? "rtl" : "ltr"}
                  className="flex h-full min-h-28 flex-col items-center justify-center rounded-2xl border-[1.5px] border-[#c48f2a] bg-gradient-to-b from-white to-[#fdf8ec] px-4 py-5 text-center shadow-[0_6px_18px_rgba(14,36,69,.10)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(14,36,69,.18)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
                >
                  <span lang="he" className="font-serif text-[22px] font-bold leading-tight text-[#0e2445]">{t.primary}</span>
                  {t.secondary ? <bdi className="mt-1 text-[15px] font-semibold text-[#1b2430]">{t.secondary}</bdi> : null}
                  <span className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-[#55657c]">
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
