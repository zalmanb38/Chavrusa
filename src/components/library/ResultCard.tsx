import { publisherOnce } from "@/lib/library/publisher-once";
import type { Classified } from "@/lib/library/classify";
import { languagesOf } from "@/lib/library/language";
import { canonicalCardTitle, hostOf, languageName } from "@/lib/library/view";
import type { Work } from "@/lib/library/types";

type T = (key: string, values?: Record<string, string | number>) => string;

/** "Talmud Bavli: Brachos 3a", "Mishnah Berakhot / 1:1": a collection, a one or two word name and a reference, nothing else. */
export function isPlainRestatement(title: string): boolean {
  return /^((Talmud (Bavli|Yerushalmi)|Mishnah|Mishneh Torah)[: ]+)?[A-Z][A-Za-z'’]+( [A-Z][A-Za-z'’]+)?( *\/? *\d+[ab]?([:.]\d+)?)?$/.test(title.trim());
}

const BADGE: Record<string, { key: string; style: string; mark: string }> = {
  exact: { key: "bEx", style: "border-[#35603c] bg-[#e9f2ea] text-[#2a4d30]", mark: "✓" },
  partial: { key: "bPa", style: "border-[#7a5713] bg-[#fbf3df] text-[#6b4c10]", mark: "◐" },
  related: { key: "bRe", style: "border-dashed border-slate-400 bg-slate-50 text-slate-700", mark: "↔" },
  discovery: { key: "bDi", style: "border-dashed border-slate-400 bg-slate-50 text-slate-700", mark: "☰" },
};

const ICON: Record<string, string> = {
  audio: "M4 13a8 8 0 0 1 16 0v5a2 2 0 0 1-2 2h-1v-6h3M4 13v5a2 2 0 0 0 2 2h1v-6H4",
  video: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm5 4v6l5-3z",
  text: "M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13C17 4 14 4.500 12 6zm0 0v13",
  mixed: "M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13C17 4 14 4.500 12 6zm0 0v13",
};

export function FormatIcon({ format, className = "h-5 w-5" }: { format: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICON[format] ?? ICON.text} />
    </svg>
  );
}

export default function ResultCard({
  item,
  t,
  featured = false,
  featuredCaption,
  blockedUntilEdition = false,
  showBadge = true,
  kicker,
  covers,
  relation,
  note,
  hebrew,
  work,
  locale,
  compact = false,
  saveSlot,
}: {
  item: Classified;
  t: T;
  featured?: boolean;
  featuredCaption?: string;
  /** Text card whose edition has to be chosen first: shown, not linked. */
  blockedUntilEdition?: boolean;
  showBadge?: boolean;
  /** Data string shown beside the provider, e.g. a commentator's name. */
  kicker?: string;
  /** The verified base reference this commentary explains (digits only, from its structured scope). */
  covers?: string;
  /** Approved wording saying how that covered reference relates to the requested one. */
  relation?: string;
  /** Draft label for a derived (never stored) reference link. */
  note?: string;
  /** Hebrew-first canonical name of the one Sefer this resource belongs to; the original title stays directly beneath it. */
  hebrew?: string;
  /** The work this card is shown for. When the association is to this work and its reference is structured, the canonical Hebrew and transliterated title leads the card. */
  work?: Work;
  /** On Hebrew pages the canonical title is Hebrew only: reference words read naturally in Hebrew with no transliteration line. */
  locale?: string;
  /** One slim row instead of a card: for long lists (Sefer pages, the resource browser, search results). */
  compact?: boolean;
  /** A My Shelf control for this row; sits beside the link, never inside it. */
  saveSlot?: React.ReactNode;
}) {
  const { resource, relevance, association } = item;
  const badge = BADGE[relevance];
  // On Hebrew pages an approved Hebrew resource title leads the card and the original title stays beneath it, unchanged.
  // A verified Hebrew title of the resource itself (a commentary, say) leads in every language.
  const approvedHe = resource.hebrewTitle;
  const canonical = approvedHe ? { hebrew: approvedHe, latin: resource.title } : work && association.workId === work.id ? canonicalCardTitle(work, association) : null;
  const host = hostOf(resource.url);
  const codes = languagesOf(resource);
  const languagePrefix = codes.length === 0 ? null : t(resource.format === "text" ? "textLang" : resource.format === "mixed" ? "avail" : "taught");
  // A partial translation is named on its own line, so it is never read as one of the languages above.
  const [partialBefore, partialAfter] = resource.partialLanguages?.length ? t("partialT", { languages: "\u0001" }).split("\u0001") : [null, null];
  const partialLine =
    partialBefore === null ? null : (
      <>
        {partialBefore}
        {resource.partialLanguages!.map((c, i) => (
          <span key={c}>
            {i > 0 ? " · " : ""}
            <bdi>{languageName(c)}</bdi>
          </span>
        ))}
        {partialAfter}
      </>
    );

  if (compact) {
    const he = canonical?.hebrew ?? hebrew;
    const latin = canonical ? canonical.latin : hebrew ? publisherOnce(resource.title, resource.provider) || resource.title : null;
    // The publisher is named once: a title or edition that repeats it in brackets drops the repeat.
    const once = (text: string) => publisherOnce(text, resource.provider);
    const original = (canonical && (locale === "he" || resource.title.trim().toLowerCase() !== canonical.latin.toLowerCase())) || (hebrew && locale === "he") ? resource.title : null;
    // A publisher title that is only the work name and the reference adds nothing under the Hebrew title.
    const restates = Boolean(canonical && original && isPlainRestatement(once(original) || original));
    const frameC = "block rounded-lg border border-[#e1e5ec] border-s-[3px] border-s-[#c48f2a] bg-white px-3 py-1.5 shadow-[0_1px_4px_rgba(14,36,69,.05)]";
    const rowBody = (
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0e2445] text-white">
          <FormatIcon format={resource.format} className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-4 break-words leading-snug sm:line-clamp-none">
            {he ? (
              <>
                <span lang="he" className="me-2 block font-serif text-[17px] font-bold text-[#0e2445] sm:inline">{he}</span>
                {locale === "he" || !latin ? null : canonical && (!approvedHe || isPlainRestatement(latin)) ? <span className="sr-only"> ({latin})</span> : <bdi className="text-[14px] italic text-[#55657c]">{latin}</bdi>}
              </>
            ) : (
              <bdi className="text-[15px] font-semibold text-[#1b2430]">{once(resource.title) || resource.title}</bdi>
            )}
          </h3>
          <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-[#55657c]">
            <span className="font-semibold">{resource.provider}</span>
            {original && once(original) ? <bdi className={restates ? "sr-only" : "italic"}>{once(original)}</bdi> : null}
            {association.edition && (canonical || !association.referenceLabel) && once(association.edition) ? <bdi>{once(association.edition)}</bdi> : null}
            {association.referenceLabel && !canonical ? <bdi>{association.referenceLabel}</bdi> : null}
            {kicker ? <bdi className="font-semibold text-[#0e2445]">{kicker}</bdi> : null}
            {languagePrefix !== null ? (
              <span>
                {languagePrefix}: {codes.map((c) => (<bdi key={c} className="ms-1 inline-block rounded border border-[#d9dee6] px-1.5 text-[12px] font-semibold">{languageName(c)}</bdi>))}
              </span>
            ) : null}
          </p>
          {partialLine ? <p className="text-[13px] text-[#55657c]">{partialLine}</p> : null}
          {covers ? <p className="mt-1 text-[13.5px] font-semibold text-[#0e2445]"><span aria-hidden="true">▤ </span><bdi>{covers}</bdi></p> : null}
          {relation ? <p className="text-[13px] text-[#55657c]">{relation}</p> : null}
          {note ? <p className="mt-1 text-[13px] font-semibold text-[#35603c]"><span aria-hidden="true">✓ </span>{note}</p> : null}
          <span className="sr-only">{t("opens")} {host} ({t("sr")})</span>
          {blockedUntilEdition ? <p className="mt-1 inline-block rounded border border-dashed border-[#7a5713] px-2 py-0.5 text-[13px] text-[#6b4c10]">{t("edFirst")}</p> : null}
        </div>
        {blockedUntilEdition ? null : (
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-8 w-8 shrink-0 rounded-lg border border-[#d9dee6] p-2 text-[#1c4b8f]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
          </svg>
        )}
      </div>
    );
    if (blockedUntilEdition) return <li dir={locale === "he" ? "rtl" : "ltr"} className={frameC}>{rowBody}</li>;
    return (
      <li dir={locale === "he" ? "rtl" : "ltr"} className={saveSlot ? "relative" : undefined}>
        <a href={resource.url} target="_blank" rel="noopener noreferrer" className={`${frameC} h-full ${saveSlot ? "pe-24" : ""} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] hover:border-[#c48f2a] hover:shadow-[0_4px_12px_rgba(14,36,69,.14)] transition`}>
          {rowBody}
        </a>
        {saveSlot ? <div className="absolute end-10 top-1/2 -translate-y-1/2">{saveSlot}</div> : null}
      </li>
    );
  }

  const base = featured
    ? "border-[#0e2445] bg-[#0e2445] text-white"
    : "border-[#c48f2a] border-t-[4px] bg-gradient-to-b from-white to-[#fdf8ec] text-[#1b2430]";
  const muted = featured ? "text-slate-200" : "text-[#55657c]";

  const body = (
    <div className="flex gap-3">
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${featured ? "border border-[#d9b25f] bg-[#d9b25f] text-[#0a1a31]" : "bg-[#0e2445] text-white"}`}
      >
        <FormatIcon format={resource.format} className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
      {canonical ? (
        <h3 className="mb-1.5">
          <span lang="he" className="block font-serif text-[26px] font-bold leading-tight">
            {canonical.hebrew}
          </span>
          {locale === "he" ? null : (
            <span className="mt-1 block text-[16px] font-semibold leading-snug">
              <bdi>{canonical.latin}</bdi>
            </span>
          )}
        </h3>
      ) : hebrew ? (
        <h3 className="mb-1">
          <span lang="he" className="block font-serif text-[26px] font-bold leading-tight">
            {hebrew}
          </span>
          {locale === "he" ? null : (
            <span className="mt-1 block text-[16px] font-semibold leading-snug">
              <bdi>{resource.title}</bdi>
            </span>
          )}
        </h3>
      ) : null}
      {featuredCaption ? (
        <p className="mb-2 text-[13px] font-semibold tracking-wide text-[#e8cd8a]">{featuredCaption}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {showBadge ? (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[13px] font-medium ${badge.style}`}
          >
            <span aria-hidden="true">{badge.mark}</span>
            {t(badge.key)}
          </span>
        ) : null}
        <span className={`text-[12.5px] font-medium ${muted}`}>{resource.provider}</span>
        {(canonical && (locale === "he" || resource.title.trim().toLowerCase() !== canonical.latin.toLowerCase())) || (hebrew && locale === "he") ? (
          <span className={`text-[12.5px] ${muted}`}>
            <bdi>{resource.title}</bdi>
          </span>
        ) : null}
        {canonical && association.edition ? (
          <span className={`text-[12.5px] ${muted}`}>
            <bdi>{association.edition}</bdi>
          </span>
        ) : null}
        {kicker ? (
          <span className={`text-[13px] font-semibold ${featured ? "text-[#e8cd8a]" : "text-[#0e2445]"}`}>
            <bdi>{kicker}</bdi>
          </span>
        ) : null}
      </div>
      {hebrew || canonical ? null : (
        <h3 className="mt-1 line-clamp-3 break-words text-[16px] font-semibold leading-snug sm:line-clamp-none">
          <bdi>{resource.title}</bdi>
        </h3>
      )}
      {covers ? (
        <p className={`mt-2 inline-flex items-center gap-2 rounded-md border px-2 py-0.5 text-[14.5px] font-semibold ${featured ? "border-[#d9b25f] text-[#e8cd8a]" : "border-[#0e2445] text-[#0e2445]"}`}>
          <span aria-hidden="true">▤</span>
          <bdi>{covers}</bdi>
        </p>
      ) : null}
      {relation ? <p className={`mt-1 text-[14px] ${muted}`}>{relation}</p> : null}
      {association.referenceLabel && !canonical ? (
        <p className={`mt-0.5 flex flex-wrap gap-x-3 text-[13px] ${muted}`}>
          <bdi>{association.referenceLabel}</bdi>
          {association.edition ? <bdi>{association.edition}</bdi> : null}
        </p>
      ) : null}
      {languagePrefix !== null ? (
        <p className={`mt-1 text-[12.5px] ${muted}`}>
          {languagePrefix}:{" "}
          {codes.map((c, i) => (
            <span key={c}>
              {i > 0 ? " · " : ""}
              <bdi>{languageName(c)}</bdi>
            </span>
          ))}
        </p>
      ) : null}
      {partialLine ? <p className={`text-[12.5px] ${muted}`}>{partialLine}</p> : null}
      <span className="sr-only">
        {t("opens")} {host} ({t("sr")})
      </span>
      {blockedUntilEdition ? (
        <p className="mt-1.5 inline-block rounded border border-dashed border-[#7a5713] px-2 py-0.5 text-[13.5px] text-[#6b4c10]">
          {t("edFirst")}
        </p>
      ) : null}
      </div>
      {blockedUntilEdition ? null : (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={`mt-1 h-3.5 w-3.5 shrink-0 ${featured ? "text-slate-300" : "text-slate-400"}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
        </svg>
      )}
    </div>
  );

  const frame = `block h-full rounded-2xl border-[1.5px] p-5 shadow-[0_6px_18px_rgba(14,36,69,.10)] ${base}`;
  if (blockedUntilEdition) {
    return <li dir={locale === "he" ? "rtl" : "ltr"} className={`${frame} ${featured ? "sm:col-span-2" : ""}`}>{body}</li>;
  }
  return (
    <li dir={locale === "he" ? "rtl" : "ltr"} className={featured ? "sm:col-span-2" : "flex"}>
      <a
        href={resource.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`${frame} w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(14,36,69,.18)] transition`}
      >
        {body}
      </a>
    </li>
  );
}
