"use client";

// Meforshim grouped by Mefaresh. Compact rows: Hebrew name first, transliteration beneath; a Mefaresh with several links is one
// expandable row. Search and category chips appear only when there is something to narrow. Links are work-level, never labelled as
// a Daf, Perek or Pasuk. Each link keeps its own save control.

import { useMemo, useState, type ReactNode } from "react";

export interface MeforshimLink {
  key: string;
  url: string;
  label: string;
  provider: string;
  save?: ReactNode;
}
export interface MeforshimGroupView {
  id: string;
  en: string;
  he: string;
  links: MeforshimLink[];
  /** "{count} resources" in the page language, for a Mefaresh with several links. */
  countLabel: string;
}
export interface MeforshimSectionView {
  key: string;
  title: string;
  groups: MeforshimGroupView[];
}
export interface MeforshimLabels {
  search: string;
  all: string;
  none: string;
}

const SEARCH_FROM = 8;
const OPEN_ALL_UP_TO = 30;
const OPEN_SMALL = 12;

function Row({ g, locale, labels, primary }: { g: MeforshimGroupView; locale: string; labels: MeforshimLabels; primary: boolean }) {
  const dir = locale === "he" ? "rtl" : "ltr";
  const hebrewFirst = g.he !== "";
  const name = (
    <span className="flex min-w-0 flex-1 flex-col">
      {hebrewFirst ? <bdi dir="rtl" lang="he" className={`font-serif font-bold leading-tight text-[#0e2445] ${primary ? "text-[24px]" : "text-[20px]"} ${locale === "he" ? "" : "text-start"}`}>{g.he}</bdi> : null}
      <span dir="ltr" className={hebrewFirst ? "text-[14px] text-[#55657c]" : "font-serif text-[18px] font-bold text-[#0e2445]"}>{g.en}</span>
    </span>
  );
  const frame = `rounded-xl border bg-white ${primary ? "border-[#c48f2a] bg-gradient-to-b from-white to-[#fdf8ec]" : "border-[#d9dee6]"}`;
  const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";
  if (g.links.length === 1) {
    const l = g.links[0];
    return (
      <li dir={dir} className="relative">
        <a href={l.url} target="_blank" rel="noopener noreferrer" className={`${frame} ${focus} flex min-h-14 items-center gap-3 px-4 py-2.5 transition hover:border-[#c48f2a] hover:shadow-[0_4px_12px_rgba(14,36,69,.14)] ${l.save ? "pe-24" : "pe-12"}`}>
          {name}
          <span className="text-[13px] text-[#55657c]">{l.provider}</span>
          <span aria-hidden="true" className="text-[#1c4b8f] rtl:-scale-x-100">↗</span>
        </a>
        {l.save ? <div className="absolute end-10 top-1/2 -translate-y-1/2">{l.save}</div> : null}
      </li>
    );
  }
  return (
    <li dir={dir} className="group col-auto [&:has(details[open])]:col-span-full">
      <details className={`${frame}`}>
        <summary className={`${focus} flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2.5`}>
          {name}
          <span className="text-[13px] text-[#55657c]">{g.countLabel}</span>
          <span aria-hidden="true" className="text-[14px] text-[#1c4b8f]">▾</span>
        </summary>
        <ul className="grid gap-x-6 gap-y-1 border-t border-[#eef1f5] px-4 py-3 sm:grid-cols-2 lg:grid-cols-3">
          {g.links.map((l) => (
            <li key={l.key} className="relative flex items-center gap-2">
              <a href={l.url} target="_blank" rel="noopener noreferrer" className={`${focus} min-h-9 flex-1 py-1.5 text-[14px] text-[#1c4b8f] underline-offset-2 hover:underline`}>{l.label}</a>
              {l.save}
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

export default function MeforshimList({ sections, locale, labels, torahDir }: { sections: MeforshimSectionView[]; locale: string; labels: MeforshimLabels; torahDir: "rtl" | "ltr" }) {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<string | null>(null);
  const total = useMemo(() => sections.reduce((n, s) => n + s.groups.length, 0), [sections]);
  const needle = q.trim().toLowerCase();
  const shown = sections
    .filter((s) => only === null || s.key === only)
    .map((s) => ({ ...s, groups: s.groups.filter((g) => !needle || g.en.toLowerCase().includes(needle) || g.he.includes(needle)) }))
    .filter((s) => s.groups.length > 0);
  const headings = sections.length > 1;
  const pageDirection = locale === "he" ? "rtl" : "ltr";
  return (
    <div dir={pageDirection}>
      {total >= SEARCH_FROM || headings ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {total >= SEARCH_FROM ? (
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={labels.search} aria-label={labels.search} className="min-h-10 w-full rounded-full border border-[#d9dee6] bg-white px-4 text-[15px] sm:w-64" />
          ) : null}
          {headings ? (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={labels.all}>
              {[{ key: null as string | null, title: labels.all }, ...sections].map((s) => (
                <button key={s.key ?? "all"} type="button" aria-pressed={only === s.key} onClick={() => setOnly(s.key)} className={`min-h-9 rounded-full border px-3 text-[14px] ${only === s.key ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#d9dee6] bg-white text-[#0e2445]"}`}>{s.title}</button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {shown.length === 0 ? <p role="status" className="mt-4 text-[15px] text-slate-600">{labels.none}</p> : null}
      {shown.map((s) => {
        const open = s.key === "primary" || s.groups.length <= OPEN_SMALL || total <= OPEN_ALL_UP_TO || needle !== "" || only !== null || undefined;
        const list = (
          <ul dir={torahDir} className="mt-2 grid gap-2 sm:grid-cols-2">
            {s.groups.map((g) => <Row key={g.id} g={g} locale={locale} labels={labels} primary={s.key === "primary"} />)}
          </ul>
        );
        return headings ? (
          <details key={s.key} open={open} className="group mt-4">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 font-sans text-[13px] font-semibold uppercase tracking-wide text-[#7a5713]">
              <bdi>{s.title}</bdi>
              <span className="font-normal normal-case text-slate-600">· {s.groups.length}</span>
              <span aria-hidden="true" className="ms-auto text-[14px] text-slate-600 transition-transform group-open:rotate-180">▾</span>
            </summary>
            {list}
          </details>
        ) : (
          <div key={s.key} className="mt-3">{list}</div>
        );
      })}
    </div>
  );
}
