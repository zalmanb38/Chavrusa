"use client";
// One line of same-page anchors that stays with the reader and marks the section in view. Plain links without script.
import { useEffect, useState } from "react";
import { TORAH_ORDER_DIR } from "@/lib/library/direction";
import s from "./theme.module.css";

export interface Jump { anchor: string; hebrew: string; latin: string | null }

export default function JumpTabs({ items, label }: { items: Jump[]; label: string }) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      let cur: string | null = null;
      for (const it of items) if ((document.getElementById(it.anchor)?.getBoundingClientRect().top ?? Infinity) <= 150) cur = it.anchor;
      setActive(cur);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, [items]);
  return (
    <nav aria-label={label} className={s.tabs}>
      <ul dir={TORAH_ORDER_DIR} className={s.tabsList}>
        {items.map((it) => (
          <li key={it.anchor}>
            <a href={`#${it.anchor}`} aria-current={active === it.anchor ? "true" : undefined} className={s.tab}>
              <span lang="he" className={s.tabHe}>{it.hebrew}</span>
              {it.latin ? <bdi className={s.tabLatin}>{it.latin}</bdi> : null}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
