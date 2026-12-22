"use client";
// Sefer → Hilchos (or Seder → Masechta) → Perek, in place: open a Sefer, open one Hilchos, pick a Perek. A filter box
// narrows long works. Destinations are the hrefs it is given, so existing reference links and deep links are unchanged.
import { useId, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { TORAH_ORDER_DIR } from "@/lib/library/direction";
import s from "./theme.module.css";

export interface HierItem { key: string; he: string; latin: string | null; count?: number; perakim: { n: number; href: string }[]; href?: string }
export interface HierGroup { key: string; he: string; latin: string | null; items: HierItem[] }
export interface HierLabels { filter: string; none: string; perek: string; resources: string; parts: string }

export default function HierarchyNav({ groups, labels, locale, initialOpen }: { groups: HierGroup[]; labels: HierLabels; locale: string; initialOpen?: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(initialOpen ?? null);
  const id = useId();
  const needle = q.trim().toLowerCase();
  const shown = useMemo(
    () => (needle ? groups.map((g) => ({ ...g, items: g.items.filter((i) => `${i.he} ${i.latin ?? ""} ${i.key}`.toLowerCase().includes(needle)) })).filter((g) => g.items.length) : groups),
    [groups, needle],
  );
  const dir = locale === "he" ? "rtl" : "ltr";
  return (
    <div>
      <div className={s.hierTools}>
        <input type="search" className={s.filterInput} value={q} onChange={(e) => setQ(e.target.value)} aria-label={labels.filter} placeholder={labels.filter} />
      </div>
      {shown.length === 0 ? <p role="status" className={s.note}>{labels.none}</p> : null}
      <div dir={TORAH_ORDER_DIR} className={s.groups}>
        {shown.map((g) => (
          <details key={g.key} dir={dir} className={s.group} open={needle ? true : g.items.some((i) => i.key === initialOpen) || undefined}>
            <summary className={s.summary}>
              <span className={s.summaryName} lang="he">{g.he}</span>
              {g.latin && locale !== "he" ? <bdi className={s.summaryLatin}>{g.latin}</bdi> : null}
              <span className={s.summaryMeta}>{labels.parts.replace("{n}", String(g.items.length))} <span className={s.chev} aria-hidden="true">▾</span></span>
            </summary>
            <ul className={s.items}>
              {g.items.map((it) => {
                const isOpen = open === it.key;
                const panel = `${id}-${it.key.replace(/\W+/g, "-")}`;
                return (
                  <li key={it.key} className={s.item}>
                    <button type="button" className={s.itemBtn} aria-expanded={isOpen} aria-controls={panel} onClick={() => setOpen(isOpen ? null : it.key)}>
                      <span className={s.summaryName} lang="he" style={{ fontSize: "1rem" }}>{it.he}</span>
                      {it.latin && locale !== "he" ? <bdi className={s.summaryLatin}>{it.latin}</bdi> : null}
                      <span className={s.summaryMeta}>{it.count ? labels.resources.replace("{n}", String(it.count)) : null}</span>
                    </button>
                    {isOpen ? (
                      <div id={panel} dir={TORAH_ORDER_DIR} className={s.perakim} role="group" aria-label={`${labels.perek}: ${it.latin ?? it.he}`}>
                        {it.perakim.map((p) => (
                          <Link key={p.n} href={p.href} className={s.perek}>{p.n}</Link>
                        ))}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </details>
        ))}
      </div>
    </div>
  );
}
