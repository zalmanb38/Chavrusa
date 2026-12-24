"use client";
// Section navigation for a subject page (Chumash / Nevi'im / Kesuvim; the Sedarim; the Sefarim of the Rambam; ...): one
// substantial bilingual bar with a clear active state. In anchor mode each entry scrolls to its section on the same page and the
// active entry follows the reader down the page; a plain keyboard-reachable link set underneath, no script needed to use it.
import { useEffect, useState } from "react";

export interface SectionNavItem {
  key: string;
  anchor: string;
  hebrew: string;
  latin: string | null;
}

export const barItem = (on: boolean) =>
  `flex min-h-[2.9rem] min-w-[6.5rem] flex-1 whitespace-nowrap flex-col items-center justify-center border-b-[3px] px-3 py-1.5 text-center transition focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[#1c4b8f] ${
    on ? "border-[#c48f2a] bg-[#0e2445] text-white" : "border-transparent bg-white text-[#0e2445] hover:bg-[#fdf8ec]"
  }`;
export const barFrame = "mt-4 overflow-hidden rounded-xl border border-[#c48f2a] bg-white shadow-[0_3px_10px_rgba(14,36,69,.10)]";

export function BarLabel({ item, on, prominent = false }: { item: SectionNavItem; on: boolean; prominent?: boolean }) {
  return (
    <>
      <span lang="he" className={`font-serif font-bold leading-tight ${prominent ? "text-[19px]" : "text-[18px]"}`}>{item.hebrew}</span>
      {item.latin ? <bdi className={`text-[13px] leading-tight ${on ? "text-[#e8cd8a]" : "text-[#55657c]"}`}>{item.latin}</bdi> : null}
    </>
  );
}

export default function SectionNavBar({ items, label, dir }: { items: SectionNavItem[]; label: string; dir: "ltr" | "rtl" }) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      let cur: string | null = null;
      for (const it of items) {
        const el = document.getElementById(it.anchor);
        if (el && el.getBoundingClientRect().top <= 140) cur = it.anchor;
      }
      setActive(cur);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("hashchange", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("hashchange", read);
    };
  }, [items]);
  return (
    <nav aria-label={label} className={`${barFrame} sticky top-[calc(3.6rem+env(safe-area-inset-top))] z-10`}>
      <ul dir={dir} className="flex overflow-x-auto divide-x divide-[#e8dcc0] rtl:divide-x-reverse">
        {items.map((it) => {
          const on = active === it.anchor;
          return (
            <li key={it.key} className="flex flex-1">
              <a href={`#${it.anchor}`} aria-current={on ? "true" : undefined} className={barItem(on)}>
                <BarLabel item={it} on={on} />
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
