/**
 * The title of a Library banner: the Hebrew name alone when there is one, in every language (owner, 24 December).
 * The other name stays available to screen readers. `titles` may arrive in either order.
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
      {hebrew ? <bdi lang="he" dir="rtl" className="text-[30px] text-[#e8cd8a] sm:text-[34px]">{hebrew}</bdi> : <bdi>{other}</bdi>}
      {hebrew && other ? <span className="sr-only"> ({other})</span> : null}
    </h1>
  );
}
