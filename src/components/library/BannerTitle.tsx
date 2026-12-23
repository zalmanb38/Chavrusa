/**
 * The title of a Library banner: English on the left, Hebrew on the right, at equal weight with a fine divider.
 * Hebrew pages show the Hebrew name alone. `titles` may arrive in either order.
 */
export default function BannerTitle({ locale, titles }: { locale: string; titles: readonly (string | null | undefined)[] }) {
  const all = titles.filter((v): v is string => Boolean(v));
  const hebrew = all.find((v) => /[\u0590-\u05FF]/.test(v));
  const other = all.find((v) => v !== hebrew);
  if (locale === "he") {
    return (
      <h1 className="text-center font-serif text-[27px] leading-tight" dir="rtl">
        <bdi>{hebrew ?? other}</bdi>
      </h1>
    );
  }
  return (
    <h1 dir="ltr" className="flex flex-wrap items-center justify-center gap-x-3.5 text-center font-serif text-[25px] leading-tight sm:text-[28px]">
      {other ? <bdi>{other}</bdi> : null}
      {other && hebrew ? <span aria-hidden="true" className="h-6 w-px bg-[#c48f2a]" /> : null}
      {hebrew ? <bdi lang="he" dir="rtl" className="text-[#e8cd8a]">{hebrew}</bdi> : null}
    </h1>
  );
}
