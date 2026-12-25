"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { isProgramOn, toggledPrefs, type ProgramKey, type ProgramPrefs } from "@/lib/learning-center/programs";

export interface TodayPrefsLabels {
  customize: string;
  hint: string;
  restore: string;
  hide: string;
  show: string;
  hiddenBar: string;
  saved: string;
  failed: string;
  done: string;
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";

/** Saves the member's choices (one PUT with the whole state) and asks the server to render the page again. */
function useSavePrefs(initial: ProgramPrefs) {
  const router = useRouter();
  const [prefs, setPrefs] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saved" | "failed">("idle");
  const seq = useRef(0);
  async function save(next: ProgramPrefs) {
    const mine = ++seq.current;
    const before = prefs;
    setPrefs(next);
    setStatus("idle");
    try {
      const res = await fetch("/api/learning/programs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      if (mine !== seq.current) return;
      if (res.ok) { setStatus("saved"); router.refresh(); } else { setPrefs(before); setStatus("failed"); }
    } catch {
      if (mine === seq.current) { setPrefs(before); setStatus("failed"); }
    }
  }
  return { prefs, status, save };
}

/** Collapsed by default: a native disclosure, so it works from the keyboard and screen readers with no extra code. */
export function TodayPrefs({ initial, programs, labels }: { initial: ProgramPrefs; programs: { key: ProgramKey; label: string }[]; labels: TodayPrefsLabels }) {
  const { prefs, status, save } = useSavePrefs(initial);
  const toggle = (key: ProgramKey) => void save(toggledPrefs(prefs, key));
  // Each change is already saved; Done only closes the panel and returns to its button.
  const panel = useRef<HTMLDetailsElement>(null);
  const close = () => {
    if (!panel.current) return;
    panel.current.open = false;
    panel.current.querySelector("summary")?.focus();
  };
  return (
    <details ref={panel} className="group relative">
      <summary className={`tl-custom inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full border border-[#e8dcc0] px-3.5 text-[13.5px] font-semibold text-[#1c4b8f] [&::-webkit-details-marker]:hidden ${FOCUS}`}>
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h8M13 4h1M2 12h1M6 12h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><circle cx="11.5" cy="4" r="1.7" fill="none" stroke="currentColor" strokeWidth="1.5" /><circle cx="4.5" cy="12" r="1.7" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
        {labels.customize}
      </summary>
      <fieldset className="absolute end-0 top-full z-20 mt-1.5 w-[min(92vw,640px)] rounded-xl border border-[rgba(196,143,42,.42)] bg-white px-3.5 pb-2 pt-1.5 shadow-[0_10px_28px_rgba(14,36,69,.18)]">
        <legend className="px-1 text-[13.5px] font-semibold text-[#55657c]">{labels.hint}</legend>
        <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
          {programs.map((p) => (
            <label key={p.key} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] text-[#1b2430]">
              <input type="checkbox" checked={isProgramOn(prefs, p.key)} onChange={() => toggle(p.key)} className={`h-5 w-5 accent-[#0e2445] ${FOCUS}`} />
              <span>{p.label}</span>
            </label>
          ))}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 border-t border-[#e1e5ec] pt-1">
          <button type="button" onClick={() => void save({ hidden: [], visible: true })} className={`inline-flex min-h-11 items-center text-[14.5px] font-semibold text-[#1c4b8f] underline underline-offset-2 ${FOCUS}`}>{labels.restore}</button>
          <button type="button" onClick={() => void save({ ...prefs, visible: false })} className={`inline-flex min-h-11 items-center text-[14.5px] font-semibold text-[#1c4b8f] underline underline-offset-2 ${FOCUS}`}>{labels.hide}</button>
          <span role="status" aria-live="polite" className={`text-[14px] ${status === "failed" ? "text-[#8a2b1d]" : "text-[#55657c]"}`}>
            {status === "saved" ? labels.saved : status === "failed" ? labels.failed : ""}
          </span>
          <button type="button" onClick={close} className={`ms-auto inline-flex min-h-11 items-center rounded-full bg-[#0e2445] px-6 text-[14.5px] font-semibold text-white hover:bg-[#143765] ${FOCUS}`}>{labels.done}</button>
        </div>
      </fieldset>
    </details>
  );
}

/** What remains when the member has hidden Today's Learning: one slim line and a way back. */
export function TodayHiddenBar({ initial, labels }: { initial: ProgramPrefs; labels: Pick<TodayPrefsLabels, "hiddenBar" | "show" | "failed"> }) {
  const { prefs, status, save } = useSavePrefs(initial);
  return (
    <section aria-label={labels.hiddenBar} className="flex flex-wrap items-center justify-between gap-x-4 rounded-2xl border border-[rgba(196,143,42,.42)] bg-white px-4 shadow-[0_6px_18px_rgba(14,36,69,.07)]">
      <p className="font-serif text-[16px] text-[#0e2445]">{labels.hiddenBar}</p>
      <button type="button" onClick={() => void save({ ...prefs, visible: true })} className={`inline-flex min-h-11 items-center text-[14.5px] font-semibold text-[#1c4b8f] underline underline-offset-2 ${FOCUS}`}>{labels.show}</button>
      {status === "failed" ? <p role="alert" className="basis-full pb-2 text-[14px] text-[#8a2b1d]">{labels.failed}</p> : null}
    </section>
  );
}
