"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";

export interface PickerItem {
  href: string;
  label: string;
  current?: boolean;
  count?: number;
  /** An address on a publisher's site: opens in a new tab. */
  external?: boolean;
  /** A heading the item sits under, where the work has them. */
  group?: string;
}

/**
 * A closed, searchable list in place of a wall of buttons. Every entry stays a real link, so it works without
 * typing and keeps its shareable address. `grid` lays short entries (numbers) side by side.
 */
export default function SearchablePicker({ label, searchLabel, items, grid = false, dir }: { label: string; searchLabel: string; items: readonly PickerItem[]; grid?: boolean; dir?: "rtl" | "ltr" }) {
  const [query, setQuery] = useState("");
  const current = items.find((i) => i.current);
  const needle = query.trim().toLocaleLowerCase();
  const shown = needle ? items.filter((i) => i.label.toLocaleLowerCase().includes(needle)) : items;
  const groups = [...new Set(shown.map((i) => i.group ?? ""))];

  const cls = (i: PickerItem) =>
    `flex min-h-11 min-w-11 items-center justify-between gap-2 rounded-lg border px-3 text-[14.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${i.current ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#e1e5ec] bg-white text-[#1b2430] hover:border-[#c48f2a]"} ${grid ? "justify-center" : ""}`;
  const body = (i: PickerItem) => (
    <>
      <bdi>{i.label}</bdi>
      {i.count ? <span className="text-[13px] opacity-75">{i.count}</span> : null}
    </>
  );

  return (
    <details className="mt-2 rounded-xl border border-[#d9dee6] bg-white px-3 py-1">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
        <span className="font-semibold text-[#0e2445]">
          {label}
          {current ? <bdi className="ms-2 font-normal text-slate-700">{current.label}</bdi> : null}
        </span>
        <span aria-hidden="true" className="text-slate-600">▾</span>
      </summary>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={searchLabel}
        aria-label={`${searchLabel}: ${label}`}
        className="mt-1 mb-2 min-h-11 w-full rounded-full border border-[#d9dee6] bg-white px-4 text-[15px] text-[#1b2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
      />
      <div className="max-h-72 overflow-y-auto pb-2">
        {groups.map((group) => (
          <div key={group}>
            {group ? <h3 className="mt-2 px-1 font-serif text-[16px] text-[#0e2445]"><bdi>{group}</bdi></h3> : null}
            <ul dir={dir} className={grid ? "mt-1 flex flex-wrap gap-1.5" : "mt-1 grid gap-1 sm:grid-cols-2 lg:grid-cols-3"}>
              {shown.filter((i) => (i.group ?? "") === group).map((i) => (
                <li key={i.href}>
                  {i.external ? (
                    <a href={i.href} target="_blank" rel="noopener noreferrer" className={cls(i)}>{body(i)}</a>
                  ) : (
                    <Link href={i.href} aria-current={i.current ? "true" : undefined} className={cls(i)}>{body(i)}</Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}
