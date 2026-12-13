// "Back" navigation shown directly beneath the search / reference controls: clear, tappable pills rather than a small breadcrumb.
// Torah Library first, then the subject, then (for a commentary or similar) the parent Sefer. The current page is not repeated.
import { Link } from "@/i18n/navigation";

export type BackLinkItem = { href: string; hebrew?: string; label: string };

function Chevron() {
  // Points toward "back": left in left-to-right pages, right in Hebrew.
  return (
    <span aria-hidden="true" className="text-[#c48f2a]">
      <span className="rtl:hidden">‹</span>
      <span className="hidden rtl:inline">›</span>
    </span>
  );
}

export default function BackLinks({ items, label, tone = "light", align = "start", className = "" }: { items: BackLinkItem[]; label: string; tone?: "light" | "dark"; align?: "start" | "center"; className?: string }) {
  const pill =
    tone === "dark"
      ? "border-[#d9b25f] bg-white/10 text-white hover:bg-white/20 focus-visible:outline-[#e8cd8a]"
      : "border-[#c48f2a] bg-white text-[#0e2445] hover:bg-[#fdf8ec] focus-visible:outline-[#1c4b8f]";
  return (
    <nav aria-label={label} className={className}>
      <ul className={`flex flex-wrap items-center gap-2 ${align === "center" ? "justify-center" : "justify-start"}`}>
        {items.map((it) => (
          <li key={it.href}>
            <Link href={it.href} className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 ${pill}`}>
              <Chevron />
              {it.hebrew ? (
                <>
                  <span lang="he" dir="rtl" className="font-serif text-[17px]">{it.hebrew}</span>
                  <bdi className="text-[14.5px] font-normal opacity-80">{it.label}</bdi>
                </>
              ) : (
                <bdi className="text-[15px]">{it.label}</bdi>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
