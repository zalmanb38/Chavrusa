import type { ShelfEntry } from "@/components/learning/ShelfList";
import { TORAH_ORDER_DIR } from "@/lib/library/direction";

/**
 * The optional bookshelf view: a plain navy and gold cover carrying the item's own catalogue title.
 * These are generic covers, never a picture of a publisher's edition. Notes, status and removal stay in the list view.
 */
export default function ShelfBooks({ entries, locale, unavailable }: { entries: readonly ShelfEntry[]; locale: string; unavailable: string }) {
  return (
    <ul dir={TORAH_ORDER_DIR} className="grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-4 md:grid-cols-6">
      {entries.map((e) => {
        const href = e.available && e.href ? (e.external ? e.href : `/${locale}${e.href}`) : null;
        const cover = (
          <span className="flex aspect-[3/4] flex-col items-center justify-center gap-1.5 rounded-md border border-[#c48f2a] bg-gradient-to-b from-[#12305c] to-[#0a1a31] p-2 text-center shadow-[0_4px_10px_rgba(14,36,69,.2)] outline outline-1 -outline-offset-4 outline-[rgba(232,205,138,.45)]">
            {e.hebrew ? <span lang="he" dir="rtl" className="line-clamp-4 font-serif text-[16px] font-bold leading-tight text-white">{e.hebrew}</span> : null}
            {e.hebrew ? (locale === "he" ? null : <span className="sr-only">{e.latin}</span>) : <bdi className="line-clamp-3 text-[12px] leading-tight text-[#e8cd8a]">{e.latin}</bdi>}
          </span>
        );
        return (
          <li key={e.id} className="flex flex-col gap-1">
            {href ? (
              <a href={href} {...(e.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="block rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">{cover}</a>
            ) : (
              <>
                {cover}
                <span className="text-[12px] text-[#6b4c10]">{unavailable}</span>
              </>
            )}
            <bdi className="line-clamp-2 text-center text-[12.5px] text-[#55657c]">{e.detail}</bdi>
          </li>
        );
      })}
    </ul>
  );
}
