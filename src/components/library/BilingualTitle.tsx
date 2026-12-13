// One bilingual title block used throughout the Library: the Hebrew name prominent, the English (or other Latin-script)
// name directly beneath it, both starting on the same side. Titles are shown exactly as catalogued; nothing is translated here.
const HEBREW = /[\u0590-\u05FF]/;

export default function BilingualTitle({
  primary,
  secondary,
  primaryClass = "text-[24px] font-serif leading-tight",
  secondaryClass = "text-[15.5px] text-slate-600",
  hebrewOnly = false,
}: {
  primary: string;
  secondary: string | null;
  primaryClass?: string;
  secondaryClass?: string;
  /** Hebrew pages show the canonical Hebrew name alone. */
  hebrewOnly?: boolean;
}) {
  return (
    <>
      <span className={`block ${primaryClass}`} lang={HEBREW.test(primary) ? "he" : undefined}>
        {primary}
      </span>
      {secondary && !hebrewOnly ? (
        <span className={`mt-0.5 block ${secondaryClass}`}>
          <bdi>{secondary}</bdi>
        </span>
      ) : null}
    </>
  );
}
