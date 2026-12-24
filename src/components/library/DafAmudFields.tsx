import { toHebrewNumeral } from "@/lib/library/reference";

/**
 * Daf and Amud as selectors for a Bavli Sefer. No client script is needed: the Daf range comes from the Sefer's own
 * first and last Amud, and a Daf chosen without an Amud is answered by the page offering both.
 */
export default function DafAmudFields({ first, last, daf, amud, hebrewOnly, dafLabel, amudLabel }: { first: number; last: number; daf?: number; amud?: "a" | "b"; hebrewOnly: boolean; dafLabel: string; amudLabel: string }) {
  const cls = "min-h-11 w-full rounded-full border border-[#d9dee6] bg-white px-4 text-[16px] text-[#1b2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";
  return (
    <>
      <div className="min-w-0 flex-1">
        <label htmlFor="daf" className="mb-1 block text-[13.5px] text-slate-700">{dafLabel}</label>
        <select key={daf ?? "none"} id="daf" name="daf" defaultValue={daf ? String(daf) : ""} className={cls}>
          <option value="">—</option>
          {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((n) => (
            <option key={n} value={n}>{hebrewOnly ? toHebrewNumeral(n) : `${n} · ${toHebrewNumeral(n)}`}</option>
          ))}
        </select>
      </div>
      <div className="min-w-0 flex-1">
        <label htmlFor="amud" className="mb-1 block text-[13.5px] text-slate-700">{amudLabel}</label>
        <select key={`${daf}${amud}`} id="amud" name="amud" defaultValue={amud ?? ""} className={cls}>
          <option value="">—</option>
          <option value="a">{hebrewOnly ? "ע״א" : "a · ע״א"}</option>
          <option value="b">{hebrewOnly ? "ע״ב" : "b · ע״ב"}</option>
        </select>
      </div>
    </>
  );
}
