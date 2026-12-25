// "Back" navigation for Library pages: quiet, tappable pills just above the text or results they return from (design review, 25 December).
// Torah Library first, then the subject, then (for a commentary or similar) the parent Sefer. The current page is not repeated.
import { Link } from "@/i18n/navigation";

export type BackLinkItem = { href: string; hebrew?: string; label: string };

function Chevron() {
  // Points toward "back": left in left-to-right pages, right in Hebrew.
  return (
    <span aria-hidden="true" className="text-[#e8cd8a]">
      <span className="rtl:hidden">‹</span>
      <span className="hidden rtl:inline">›</span>
    </span>
  );
}

export default function BackLinks({ items, label, align = "start", className = "" }: { items: BackLinkItem[]; label: string; align?: "start" | "center"; className?: string }) {
  const pill = "border-[#c48f2a] bg-[#173a7a] text-white hover:bg-[#1f4a99] focus-visible:outline-[#1c4b8f]";
  return (
    <nav aria-label={label} className={className}>
      <ul className={`flex flex-wrap items-center gap-2 ${align === "center" ? "justify-center" : "justify-start"}`}>
        {items.map((it) => (
          <li key={it.href}>
            <Link href={it.href} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 ${pill}`}>
              <Chevron />
              {it.hebrew ? (
                <>
                  <span lang="he" dir="rtl" className="font-serif text-[15px]">{it.hebrew}</span>
                  <bdi className="text-[13.5px] font-normal text-[#e8cd8a]">{it.label}</bdi>
                </>
              ) : (
                <bdi className="text-[13.5px]">{it.label}</bdi>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
