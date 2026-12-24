"use client";

import { useState } from "react";
import { toHebrewNumeral } from "@/lib/library/reference";

/**
 * Perek and Possuk as selectors, numbered in Hebrew (with digits beside them outside Hebrew). The Possuk list follows the
 * chosen Perek, from the verse counts of the work. Field names match the typed form, so addresses are unchanged.
 */
export default function PerekPossukFields({ verses, perek, possuk, hebrewOnly, perekLabel, possukLabel }: { verses: readonly number[]; perek?: number; possuk?: number; hebrewOnly: boolean; perekLabel: string; possukLabel: string }) {
  const [chosen, setChosen] = useState(perek && perek <= verses.length ? String(perek) : "");
  const count = chosen ? verses[Number(chosen) - 1] ?? 0 : 0;
  const option = (n: number) => (
    <option key={n} value={n}>
      {hebrewOnly ? toHebrewNumeral(n) : `${n} · ${toHebrewNumeral(n)}`}
    </option>
  );
  const cls = "min-h-11 w-full rounded-full border border-[#d9dee6] bg-white px-4 text-[16px] text-[#1b2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] disabled:opacity-60";
  return (
    <>
      <div className="min-w-0 flex-1">
        <label htmlFor="perek" className="mb-1 block text-[13.5px] text-slate-700">{perekLabel}</label>
        <select id="perek" name="perek" value={chosen} onChange={(e) => setChosen(e.target.value)} className={cls}>
          <option value="">—</option>
          {verses.map((_, i) => option(i + 1))}
        </select>
      </div>
      <div className="min-w-0 flex-1">
        <label htmlFor="possuk" className="mb-1 block text-[13.5px] text-slate-700">{possukLabel}</label>
        <select key={chosen} id="possuk" name="possuk" defaultValue={possuk && Number(chosen) === perek ? String(possuk) : ""} disabled={!count} className={cls}>
          <option value="">—</option>
          {Array.from({ length: count }, (_, i) => option(i + 1))}
        </select>
      </div>
    </>
  );
}
