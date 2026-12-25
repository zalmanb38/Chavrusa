"use client";

import { useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";

export interface ViewTask { id: string; week: number; date: string; done: boolean; available: boolean; title: string; hebrew: string | null; detail: string; href: string | null; external: boolean; note?: string }

export interface PlanProgressLabels {
  week: string; markDone: string; markUndone: string; open: string; unavailable: string; failed: string; progress: string; allDone: string; nextUp: string; resume: string;
  noTasks: string; pause: string; resumePlan: string; archive: string; restore: string; edit: string; delete: string; deleteConfirm: string; due: string;
}

const btn = "inline-flex min-h-11 items-center justify-center rounded-full px-5 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";
const secondary = `${btn} border border-[#c48f2a] text-[#1c4b8f] hover:bg-[#f7f1e1] disabled:opacity-60`;

export default function PlanProgress({ planId, status, tasks: initial, labels, locale, dateText }: { planId: string; status: "active" | "paused" | "archived"; tasks: ViewTask[]; labels: PlanProgressLabels; locale: string; dateText: Record<string, string> }) {
  const router = useRouter();
  const [tasks, setTasks] = useState(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function toggle(t: ViewTask) {
    const done = !t.done;
    setTasks((p) => p.map((x) => (x.id === t.id ? { ...x, done } : x)));
    setErr("");
    try {
      const res = await fetch("/api/learning/plans", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item: t.id, done }) });
      if (!res.ok) throw new Error("x");
      router.refresh();
    } catch {
      setTasks((p) => p.map((x) => (x.id === t.id ? { ...x, done: t.done } : x)));
      setErr(labels.failed);
    }
  }

  async function setStatus(next: "active" | "paused" | "archived") {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/learning/plans", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: planId, status: next }) });
      if (!res.ok) throw new Error("x");
      router.refresh();
    } catch {
      setErr(labels.failed);
    }
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm(labels.deleteConfirm)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/learning/plans?id=${planId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("x");
      router.push("/learning/plans");
      router.refresh();
    } catch {
      setErr(labels.failed);
      setBusy(false);
    }
  }

  const done = tasks.filter((t) => t.done).length;
  const next = tasks.find((t) => !t.done) ?? null;
  const weeks: { week: number; tasks: ViewTask[] }[] = [];
  for (const t of tasks) {
    const last = weeks[weeks.length - 1];
    if (last && last.week === t.week) last.tasks.push(t);
    else weeks.push({ week: t.week, tasks: [t] });
  }
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-t-[3px] border-[rgba(196,143,42,.42)] border-t-[#c48f2a] bg-white p-4 shadow-[0_6px_18px_rgba(14,36,69,.07)]">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[14.5px] font-semibold text-[#0e2445]">{labels.progress.replace("{done}", String(done)).replace("{total}", String(tasks.length))}</p>
          <p className="text-[14px] text-[#55657c]">{pct}%</p>
        </div>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={labels.progress.replace("{done}", String(done)).replace("{total}", String(tasks.length))} className="mt-2 h-2 overflow-hidden rounded-full bg-[#e8dcc0]">
          <div className="h-full rounded-full bg-[#c48f2a]" style={{ width: `${pct}%` }} />
        </div>
        {tasks.length > 0 ? (
          <div className="mt-3">
            {next ? (
              <>
                <p className="text-[12.5px] font-semibold uppercase tracking-[0.14em] text-[#7a5713] rtl:tracking-normal">{labels.nextUp}</p>
                <p className="mt-0.5 text-[16.5px] leading-snug">
                  {next.hebrew ? <span lang="he" className="font-serif text-[18px] font-bold text-[#0e2445]">{next.hebrew}</span> : <bdi className="font-semibold text-[#1b2430]">{next.title}</bdi>}
                  <span className="ms-2 text-[14px] text-[#55657c]">{labels.due.replace("{date}", dateText[next.id] ?? next.date)}</span>
                </p>
                {next.href ? (
                  next.external ? <a href={next.href} target="_blank" rel="noopener noreferrer" className={`${secondary} mt-2 bg-[#0e2445] !text-white hover:!bg-[#16345f]`}>{labels.resume}<span className="sr-only"> ↗</span></a>
                    : <Link href={next.href} className={`${secondary} mt-2 bg-[#0e2445] !text-white hover:!bg-[#16345f]`}>{labels.resume}</Link>
                ) : null}
              </>
            ) : <p className="text-[15.5px] font-semibold text-[#0e2445]">{labels.allDone}</p>}
          </div>
        ) : null}
      </div>

      {tasks.length === 0 ? <p className="text-[15px] text-[#55657c]">{labels.noTasks}</p> : weeks.map((w) => (
        <section key={w.week} aria-label={labels.week.replace("{n}", String(w.week))} className="rounded-2xl border border-[#e1e5ec] bg-white p-3">
          <h2 className="mb-1.5 text-[13px] font-semibold uppercase tracking-[0.12em] text-[#7a5713] rtl:tracking-normal">{labels.week.replace("{n}", String(w.week))}</h2>
          <ul className="space-y-1.5">
            {w.tasks.map((t) => (
              <li key={t.id} className={`flex items-center gap-3 rounded-xl border border-[#e1e5ec] border-s-[3px] px-3 py-1.5 ${t.id === next?.id ? "border-s-[#c48f2a] bg-[#fbf6e8]" : "border-s-[#e1e5ec]"}`}>
                <input type="checkbox" checked={t.done} onChange={() => toggle(t)} aria-label={t.done ? labels.markUndone : labels.markDone} className="h-6 w-6 shrink-0 accent-[#0e2445] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]" />
                <span className="min-w-0 flex-1">
                  <span className={`block text-[15.5px] leading-snug ${t.done ? "text-[#55657c] line-through" : ""}`}>
                    {!t.available ? <span className="text-[#6b4c10]">{labels.unavailable}</span> : t.hebrew ? <span lang="he" className="font-serif text-[18px] font-bold text-[#0e2445]">{t.hebrew}</span> : <bdi className="font-semibold text-[#1b2430]">{t.title}</bdi>}
                    {t.available && t.hebrew && locale !== "he" ? <span className="sr-only"> {t.title}</span> : null}
                  </span>
                  <span className="block text-[13px] text-[#55657c]">{dateText[t.id] ?? t.date}{t.detail ? ` · ${t.detail}` : ""}</span>
                  {t.note ? <span dir="auto" className="mt-1 block whitespace-pre-wrap break-words border-s-2 border-[#c48f2a] ps-2 text-[14px] italic text-[#3a4a63]">{t.note}</span> : null}
                </span>
                {t.available && t.href ? (
                  t.external ? <a href={t.href} target="_blank" rel="noopener noreferrer" className={`${secondary} !min-h-10 !px-4 text-[14px]`}>{labels.open}<span className="sr-only"> ↗</span></a>
                    : <Link href={t.href} className={`${secondary} !min-h-10 !px-4 text-[14px]`}>{labels.open}</Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <p role="alert" className="min-h-5 text-[14.5px] text-[#8a2b1d]">{err}</p>
      <div className="flex flex-wrap gap-3 border-t border-[#e1e5ec] pt-3">
        <Link href={`/learning/plans/${planId}/edit`} className={secondary}>{labels.edit}</Link>
        {status === "active" ? <button type="button" disabled={busy} onClick={() => setStatus("paused")} className={secondary}>{labels.pause}</button> : null}
        {status === "paused" ? <button type="button" disabled={busy} onClick={() => setStatus("active")} className={secondary}>{labels.resumePlan}</button> : null}
        {status !== "archived" ? <button type="button" disabled={busy} onClick={() => setStatus("archived")} className={secondary}>{labels.archive}</button> : <button type="button" disabled={busy} onClick={() => setStatus("paused")} className={secondary}>{labels.restore}</button>}
        <button type="button" disabled={busy} onClick={remove} className={`${btn} text-[#8a2b1d] underline underline-offset-2`}>{labels.delete}</button>
      </div>
    </div>
  );
}
