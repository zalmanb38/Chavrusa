import { TORAH_ORDER_DIR } from "@/lib/library/direction";
import { Link } from "@/i18n/navigation";
import { parshaRange, type Parsha } from "@/lib/library/parshiyos";

/**
 * Compact Parshiyos index of one Chumash: Hebrew first, canonical Torah order (right to left in every locale), Hebrew only on
 * Hebrew pages. Each entry opens that Parsha's scoped learning view on the same Sefer page.
 */
export default function ParshiyosIndex({ parshiyos, base, locale, heading, selected }: { parshiyos: Parsha[]; base: string; locale: string; heading: string; selected: string | null }) {
  return (
    <details open={selected ? true : undefined} aria-labelledby="parshiyos-h" className="mt-6 rounded-2xl border border-[#e1e5ec] bg-white px-4 py-1">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
        <h2 id="parshiyos-h" className="font-serif text-2xl text-[#0e2445]">
          {heading} <span className="text-[16px] text-slate-600">· {parshiyos.length}</span>
        </h2>
        <span aria-hidden="true" className="text-[14px] text-slate-600">▾</span>
      </summary>
      <ul dir={TORAH_ORDER_DIR} className="mt-3 grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6">
        {parshiyos.map((p) => (
          <li key={p.slug}>
            <Link
              href={`${base}?parsha=${p.slug}`}
              aria-current={selected === p.slug ? "true" : undefined}
              className={`flex h-full min-h-14 flex-col items-center justify-center rounded-xl border px-2 py-2 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${
                selected === p.slug ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#c48f2a] bg-white text-[#0e2445] hover:bg-[#fdf8ec]"
              }`}
            >
              <span lang="he" className="font-serif text-[19px] font-bold leading-tight">{p.hebrew}</span>
              {locale === "he" ? null : <bdi className={`text-[13px] ${selected === p.slug ? "text-[#e8cd8a]" : "text-[#55657c]"}`}>{p.latin}</bdi>}
              <span className="sr-only"> {parshaRange(p)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="pb-3" />
    </details>
  );
}
