"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { DIMS, SECTIONS, SKILLS } from "@/lib/compat/options";
import type { CompatAnswers, DimAnswer, SubjectAnswer } from "@/lib/compat/model";

const GENERAL = ["role", "pace", "depth", "atmosphere", "method", "goals"] as const;
const empty: CompatAnswers = { v: 1, general: {}, subjects: {} };
const toggle = (xs: string[], x: string, multi: boolean): string[] => (xs.includes(x) ? xs.filter((y) => y !== x) : multi ? [...xs, x] : [x]);

function Chips({ options, value, onChange, label }: { options: readonly string[]; value: string[]; onChange: (v: string[]) => void; label: (k: string) => string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={value.includes(o)} onClick={() => onChange(toggle(value, o, true))}
          className={`min-h-11 rounded-full border px-4 text-[15px] ${value.includes(o) ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#dfe4ec] bg-white"}`}>{label(o)}</button>
      ))}
    </div>
  );
}

export default function LearningStyleForm({ initial, sections }: { initial: CompatAnswers | null; sections: string[] }) {
  const t = useTranslations("Compat");
  const [a, setA] = useState<CompatAnswers>(initial ?? empty);
  const [msg, setMsg] = useState<"" | "saved" | "cleared" | "error" | "tooFast">("");
  const [busy, setBusy] = useState(false);

  const setDim = (key: string, patch: Partial<DimAnswer>, section?: string) =>
    setA((cur) => {
      if (section) {
        const s: SubjectAnswer = { approach: [], sources: [], overrides: {}, ...cur.subjects[section] };
        const base = s.overrides?.[key] ?? cur.general[key] ?? { own: [] };
        return { ...cur, subjects: { ...cur.subjects, [section]: { ...s, overrides: { ...s.overrides, [key]: { ...base, ...patch } } } } };
      }
      return { ...cur, general: { ...cur.general, [key]: { ...(cur.general[key] ?? { own: [] }), ...patch } } };
    });
  const setSub = (section: string, patch: Partial<SubjectAnswer>) =>
    setA((cur) => ({ ...cur, subjects: { ...cur.subjects, [section]: { approach: [], sources: [], overrides: {}, ...cur.subjects[section], ...patch } } }));

  async function call(method: "PUT" | "DELETE") {
    setBusy(true); setMsg("");
    try {
      const res = await fetch("/api/compat", { method, headers: { "Content-Type": "application/json" }, body: method === "PUT" ? JSON.stringify({ answers: a }) : undefined });
      if (res.ok) { if (method === "DELETE") setA(empty); setMsg(method === "PUT" ? "saved" : "cleared"); }
      else setMsg(res.status === 429 ? "tooFast" : "error");
    } catch { setMsg("error"); } finally { setBusy(false); }
  }

  const wantLabel = (dim: string, w: string) => (w === "same" || w === "complement" || w === "any" ? t(w) : t(`want.${dim}.${w}` as never));

  const dimCard = (dim: string, section?: string) => {
    const spec = DIMS[dim];
    const cur = (section ? a.subjects[section]?.overrides?.[dim] : undefined) ?? a.general[dim] ?? { own: [] };
    const set = (patch: Partial<DimAnswer>) => setDim(dim, patch, section);
    return (
      <details key={`${section ?? "general"}-${dim}`} className="rounded-[10px] border border-[#dfe4ec] border-s-4 border-s-[#c48f2a] bg-white">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-3">
          <span className="font-bold text-[#0e2445]">{t(`dim.${dim}` as never)}</span>
          <span className="text-end text-[14.5px] text-[#7a5713]">{cur.own.map((o) => t(`opt.${dim}.${o}` as never)).join(", ")}</span>
        </summary>
        <div className="flex flex-col gap-3 px-4 pb-4">
          {spec.own.length > 0 && (
            <>
              <p className="text-[14px] text-muted">{t("usually")}</p>
              <div className="flex flex-wrap gap-2">
                {spec.own.map((o) => (
                  <button key={o} type="button" aria-pressed={cur.own.includes(o)} onClick={() => set({ own: toggle(cur.own, o, spec.multi) })}
                    className={`min-h-11 rounded-full border px-4 text-[15px] ${cur.own.includes(o) ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#dfe4ec] bg-white"}`}>{t(`opt.${dim}.${o}` as never)}</button>
                ))}
              </div>
            </>
          )}
          <p className="text-[14px] text-muted">{t("inChav")}</p>
          <div role="radiogroup" className="flex w-fit max-w-full flex-wrap overflow-hidden rounded-lg border border-[#dfe4ec]">
            {spec.wants.map((w) => {
              const on = (cur.want ?? "any") === w;
              return <button key={w} type="button" role="radio" aria-checked={on} onClick={() => set({ want: w, ...(w === "any" ? { important: false } : {}) })}
                className={`min-h-11 px-4 text-[15px] ${on ? "bg-[#f4e9cf] font-bold text-[#7a5713]" : "bg-white"}`}>{wantLabel(dim, w)}</button>;
            })}
          </div>
          {cur.want && cur.want !== "any" && (
            <label className="flex min-h-11 items-center gap-3 text-[15px]">
              <input type="checkbox" className="size-5" checked={!!cur.important} onChange={(e) => set({ important: e.target.checked })} />
              {t("matters")}
            </label>
          )}
        </div>
      </details>
    );
  };

  return (
    <div className="mx-auto max-w-3xl px-6 py-8 sm:px-10">
      <Link href="/browse?view=suggested" className="inline-flex min-h-11 items-center text-[14.5px] font-semibold text-accent underline underline-offset-2">{t("back")}</Link>
      <h1 className="mt-2 text-[28px] font-bold text-[#0e2445]">{t("title")}</h1>
      <p className="mt-1 text-[15.5px] text-[#35603c]">{t("private")}</p>
      <p className="mb-4 text-[14.5px] text-muted">{t("optional")}</p>
      <div className="flex flex-col gap-2.5">
        {GENERAL.map((d) => dimCard(d))}
        {dimCard("experience")}
        <details className="rounded-[10px] border border-[#dfe4ec] border-s-4 border-s-[#c48f2a] bg-white">
          <summary className="min-h-11 cursor-pointer px-4 py-3 font-bold text-[#0e2445]">{t("skills")}</summary>
          <div className="flex flex-col gap-3 px-4 pb-4">
            <p className="text-[14px] text-muted">{t("improve")}</p>
            <Chips options={SKILLS} value={a.improve ?? []} onChange={(v) => setA({ ...a, improve: v })} label={(k) => t(`skill.${k}` as never)} />
            <p className="text-[14px] text-muted">{t("offer")}</p>
            <Chips options={SKILLS} value={a.offer ?? []} onChange={(v) => setA({ ...a, offer: v })} label={(k) => t(`skill.${k}` as never)} />
          </div>
        </details>
      </div>
      {sections.length > 0 && (
        <>
          <h2 className="mt-8 text-[20px] font-bold text-[#0e2445]">{t("subjectTitle")}</h2>
          <p className="mb-2 text-[14.5px] text-muted">{t("subjectHint")}</p>
          <div className="flex flex-col gap-2.5">
            {sections.map((s) => {
              const sub = a.subjects[s] ?? { approach: [], sources: [] };
              return (
                <details key={s} className="rounded-[10px] border border-[#dfe4ec] border-s-4 border-s-[#c48f2a] bg-white">
                  <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-3">
                    <span className="font-bold text-[#0e2445]">{t(`section.${s}` as never)}</span>
                    <span className="text-[14.5px] text-[#7a5713]">{(sub.approach?.length ?? 0) + (sub.sources?.length ?? 0) || ""}</span>
                  </summary>
                  <div className="flex flex-col gap-3 px-4 pb-4">
                    <p className="text-[14px] text-muted">{t("approach")}</p>
                    <Chips options={SECTIONS[s].approach} value={sub.approach ?? []} onChange={(v) => setSub(s, { approach: v })} label={(k) => t(`approachName.${k}` as never)} />
                    <p className="text-[14px] text-muted">{t("sources")}</p>
                    <Chips options={SECTIONS[s].sources} value={sub.sources ?? []} onChange={(v) => setSub(s, { sources: v })} label={(k) => t(`sourceName.${k}` as never)} />
                    <details>
                      <summary className="min-h-11 cursor-pointer py-2 text-[14.5px] font-semibold text-accent">{t("diff")}</summary>
                      <div className="mt-2 flex flex-col gap-2.5">{GENERAL.map((d) => dimCard(d, s))}</div>
                    </details>
                  </div>
                </details>
              );
            })}
          </div>
        </>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-5">
        <button type="button" disabled={busy} onClick={() => call("PUT")} className="min-h-11 rounded-lg bg-[#0e2445] px-7 font-bold text-white disabled:opacity-60">{t("save")}</button>
        <button type="button" disabled={busy} onClick={() => call("DELETE")} className="min-h-11 text-[15px] text-accent underline underline-offset-2">{t("clear")}</button>
        <span role="status" className="text-[14.5px] text-muted">{msg && t(msg)}</span>
      </div>
    </div>
  );
}
