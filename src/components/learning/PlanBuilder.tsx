"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { MAX_GOAL, MAX_PLAN_ITEMS, MAX_TITLE, MINUTES_RANGE, PLAN_FORMATS, PLAN_LANGUAGES, PLAN_LEVELS, SESSIONS_RANGE, isPlanDate, moveItem, scheduleDates, type PlanFormat, type PlanLevel } from "@/lib/learning-center/plan";
import { MAX_NOTE_LENGTH } from "@/lib/learning-center/shelf";

export interface BuilderTask { id?: string; key: string; note?: string; title: string; hebrew: string | null; detail: string; available: boolean }
export interface PickOption { key: string; title: string; hebrew: string | null; detail: string }

export interface PlanBuilderLabels {
  title: string; subject: string; subjectAny: string; level: string; language: string; format: string; sessions: string; minutes: string; goal: string; goalHint: string; start: string;
  levels: Record<PlanLevel, string>; formats: Record<PlanFormat, string>; subjects: Record<string, string>;
  tasks: string; tasksHint: string; searchLabel: string; searchPlaceholder: string; fromShelf: string; add: string; added: string; resources: string; noResults: string; searching: string;
  unavailable: string; moveUp: string; moveDown: string; remove: string; noTasksYet: string; needTask: string; needTitle: string; needDate: string;
  review: string; back: string; save: string; saving: string; reviewTitle: string; reviewHint: string; pausedNote: string; schedule: string; weekN: string;
  failed: string; tooMany: string; full: string; cancel: string; note: string; notePlaceholder: string;
}

export interface BuilderInitial { id?: string; title: string; subject: string; level: PlanLevel; language: string; format: PlanFormat; sessionsPerWeek: number; minutesPerSession: number; goal: string; startDate: string; status: "active" | "paused" | "archived"; tasks: BuilderTask[] }

const inputCls = "min-h-11 w-full rounded-xl border border-[#c9d1de] bg-white px-3 text-[15.5px] text-[#1b2430] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1c4b8f]";
const btn = "inline-flex min-h-11 items-center justify-center rounded-full px-5 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";
const primary = `${btn} bg-[#0e2445] text-white hover:bg-[#16345f] disabled:opacity-60`;
const secondary = `${btn} border border-[#c48f2a] text-[#1c4b8f] hover:bg-[#f7f1e1]`;

function TaskName({ t, locale }: { t: Pick<BuilderTask, "title" | "hebrew" | "detail" | "available">; locale: string }) {
  if (!t.available) return <span className="text-[#6b4c10]">—</span>;
  return (
    <span className="min-w-0">
      {t.hebrew ? <span lang="he" className="font-serif text-[17px] font-bold text-[#0e2445]">{t.hebrew}</span> : <bdi className="font-semibold text-[#1b2430]">{t.title}</bdi>}
      {t.hebrew && locale !== "he" ? <span className="sr-only"> {t.title}</span> : null}
      {t.detail ? <span className="block text-[13px] text-[#55657c]">{t.detail}</span> : null}
    </span>
  );
}

export default function PlanBuilder({ initial, labels, locale, shelf, hasOtherActive, israel = false }: { initial: BuilderInitial; labels: PlanBuilderLabels; locale: string; shelf: PickOption[]; hasOtherActive: boolean; israel?: boolean }) {
  const router = useRouter();
  const tp = useTranslations("Plans");
  const [v, setV] = useState(initial);
  const [step, setStep] = useState<"edit" | "review">("edit");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof BuilderInitial>(k: K, val: BuilderInitial[K]) => setV((p) => ({ ...p, [k]: val }));

  // Picker
  const [q, setQ] = useState("");
  const [found, setFound] = useState<PickOption[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [res, setRes] = useState<Record<string, PickOption[] | "loading">>({});
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function onQuery(value: string) {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    const text = value.trim();
    const mine = ++seq.current;
    if (text.length < 2) { setFound(null); setSearching(false); return; }
    setSearching(true);
    timer.current = setTimeout(async () => {
      try {
        const r = await fetch(`/api/learning/plans/search?q=${encodeURIComponent(text)}`, { cache: "no-store" });
        const j = await r.json();
        if (mine !== seq.current) return;
        setFound((j.works ?? []).map((w: { key: string; title: string; hebrew: string | null; category: string }) => ({ key: w.key, title: w.title, hebrew: w.hebrew, detail: w.category })));
      } catch {
        if (mine === seq.current) setFound([]);
      } finally {
        if (mine === seq.current) setSearching(false);
      }
    }, 250);
  }

  async function showResources(opt: PickOption) {
    const id = opt.key.replace("work:", "");
    if (open === opt.key) { setOpen(null); return; }
    setOpen(opt.key);
    if (res[opt.key]) return;
    setRes((p) => ({ ...p, [opt.key]: "loading" }));
    try {
      const r = await fetch(`/api/learning/plans/search?work=${encodeURIComponent(id)}`, { cache: "no-store" });
      const j = await r.json();
      setRes((p) => ({ ...p, [opt.key]: (j.resources ?? []).map((x: { key: string; title: string; provider: string }) => ({ key: x.key, title: x.title, hebrew: null, detail: x.provider })) }));
    } catch {
      setRes((p) => ({ ...p, [opt.key]: [] }));
    }
  }

  const has = (key: string) => v.tasks.some((t) => t.key === key);
  const add = (o: PickOption) => {
    if (has(o.key) || v.tasks.length >= MAX_PLAN_ITEMS) return;
    set("tasks", [...v.tasks, { key: o.key, title: o.title, hebrew: o.hebrew, detail: o.detail, available: true }]);
  };

  function toReview() {
    if (v.title.trim().length < 1) return setErr(labels.needTitle);
    if (!isPlanDate(v.startDate)) return setErr(labels.needDate);
    if (v.tasks.length === 0) return setErr(labels.needTask);
    setErr("");
    setStep("review");
    window.scrollTo?.({ top: 0 });
  }

  async function save() {
    setBusy(true);
    setErr("");
    // A second active plan is refused by the database, so a new plan made while another is active starts paused.
    const status = !initial.id && hasOtherActive ? "paused" : v.status;
    const plan = {
      title: v.title.trim(), subject: v.subject, level: v.level, language: v.language, format: v.format, sessionsPerWeek: v.sessionsPerWeek,
      minutesPerSession: v.minutesPerSession, goal: v.goal.trim(), startDate: v.startDate, status,
      items: v.tasks.map((t) => ({ ...(t.id ? { id: t.id } : {}), key: t.key, ...(t.note ? { note: t.note } : {}) })),
    };
    try {
      const res = await fetch("/api/learning/plans", { method: initial.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(initial.id ? { id: initial.id, plan } : { plan }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.id) { router.push(`/learning/plans/${j.id}`); router.refresh(); return; }
      setErr(j.error === "too_many_plans" ? labels.tooMany : j.error === "plan_full" ? labels.full : labels.failed);
    } catch {
      setErr(labels.failed);
    }
    setBusy(false);
  }

  const langName = (code: string) => { try { return new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code; } catch { return code; } };
  const dates = scheduleDates(isPlanDate(v.startDate) ? v.startDate : "2027-01-03", v.sessionsPerWeek, v.tasks.length, israel);
  const fmtDate = (iso: string) => new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
  const label = "mb-1 block text-[14px] font-semibold text-[#0e2445]";

  if (step === "review") {
    const weeks: { week: number; idx: number[] }[] = [];
    v.tasks.forEach((_, i) => { const w = Math.floor(i / v.sessionsPerWeek) + 1; const last = weeks[weeks.length - 1]; if (last && last.week === w) last.idx.push(i); else weeks.push({ week: w, idx: [i] }); });
    return (
      <div className="space-y-4">
        <div>
          <h2 className="font-serif text-[22px] font-bold text-[#0e2445]">{labels.reviewTitle}</h2>
          <p className="text-[14.5px] text-[#55657c]">{labels.reviewHint}</p>
        </div>
        <div className="rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-4">
          <p className="font-serif text-[19px] font-bold text-[#0e2445]"><bdi>{v.title.trim()}</bdi></p>
          <p className="text-[14.5px] text-[#55657c]">{tp("cadence", { sessions: v.sessionsPerWeek, minutes: v.minutesPerSession })}</p>
          {v.goal.trim() ? <p className="mt-1 text-[15px]"><bdi>{v.goal.trim()}</bdi></p> : null}
        </div>
        <section aria-label={labels.schedule} className="space-y-3">
          {weeks.map((w) => (
            <div key={w.week} className="rounded-2xl border border-[#e1e5ec] bg-white p-3">
              <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-[0.12em] text-[#7a5713] rtl:tracking-normal">{labels.weekN.replace("{n}", String(w.week))}</h3>
              <ol className="space-y-1.5">
                {w.idx.map((i) => (
                  <li key={v.tasks[i].key} className="flex items-start gap-3 text-[15px]">
                    <span className="w-24 shrink-0 text-[13.5px] text-[#55657c]">{fmtDate(dates[i])}</span>
                    <span className="min-w-0">
                      <TaskName t={v.tasks[i]} locale={locale} />
                      {v.tasks[i].note?.trim() ? <span dir="auto" className="mt-0.5 block whitespace-pre-wrap break-words text-[14px] italic text-[#3a4a63]">{v.tasks[i].note}</span> : null}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>
        {!initial.id && hasOtherActive ? <p className="rounded-xl bg-[#f7f1e1] px-3 py-2 text-[14.5px] text-[#6b4c10]">{labels.pausedNote}</p> : null}
        <p role="alert" className="min-h-5 text-[14.5px] text-[#8a2b1d]">{err}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={save} disabled={busy} className={primary}>{busy ? labels.saving : labels.save}</button>
          <button type="button" onClick={() => setStep("edit")} disabled={busy} className={secondary}>{labels.back}</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); toReview(); }} className="space-y-6" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="pl-title" className={label}>{labels.title}</label>
          <input id="pl-title" value={v.title} maxLength={MAX_TITLE} onChange={(e) => set("title", e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="pl-subject" className={label}>{labels.subject}</label>
          <select id="pl-subject" value={v.subject} onChange={(e) => set("subject", e.target.value)} className={inputCls}>
            <option value="">{labels.subjectAny}</option>
            {Object.entries(labels.subjects).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pl-level" className={label}>{labels.level}</label>
          <select id="pl-level" value={v.level} onChange={(e) => set("level", e.target.value as PlanLevel)} className={inputCls}>
            {PLAN_LEVELS.map((l) => <option key={l} value={l}>{labels.levels[l]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pl-lang" className={label}>{labels.language}</label>
          <select id="pl-lang" value={v.language} onChange={(e) => set("language", e.target.value)} className={inputCls}>
            {PLAN_LANGUAGES.map((l) => <option key={l} value={l}>{langName(l)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pl-format" className={label}>{labels.format}</label>
          <select id="pl-format" value={v.format} onChange={(e) => set("format", e.target.value as PlanFormat)} className={inputCls}>
            {PLAN_FORMATS.map((f) => <option key={f} value={f}>{labels.formats[f]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pl-sessions" className={label}>{labels.sessions}</label>
          <input id="pl-sessions" type="number" inputMode="numeric" min={SESSIONS_RANGE[0]} max={SESSIONS_RANGE[1]} value={v.sessionsPerWeek} onChange={(e) => set("sessionsPerWeek", Math.min(SESSIONS_RANGE[1], Math.max(SESSIONS_RANGE[0], Math.round(Number(e.target.value) || SESSIONS_RANGE[0]))))} className={inputCls} />
        </div>
        <div>
          <label htmlFor="pl-minutes" className={label}>{labels.minutes}</label>
          <input id="pl-minutes" type="number" inputMode="numeric" min={MINUTES_RANGE[0]} max={MINUTES_RANGE[1]} step={5} value={v.minutesPerSession} onChange={(e) => set("minutesPerSession", Math.min(MINUTES_RANGE[1], Math.max(MINUTES_RANGE[0], Math.round(Number(e.target.value) || MINUTES_RANGE[0]))))} className={inputCls} />
        </div>
        <div>
          <label htmlFor="pl-start" className={label}>{labels.start}</label>
          <input id="pl-start" type="date" value={v.startDate} onChange={(e) => set("startDate", e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="pl-goal" className={label}>{labels.goal}</label>
          <input id="pl-goal" value={v.goal} maxLength={MAX_GOAL} onChange={(e) => set("goal", e.target.value)} aria-describedby="pl-goal-hint" className={inputCls} />
          <p id="pl-goal-hint" className="mt-1 text-[13px] text-[#55657c]">{labels.goalHint}</p>
        </div>
      </div>

      <section aria-labelledby="pl-tasks" className="space-y-3">
        <div>
          <h2 id="pl-tasks" className="font-serif text-[20px] font-bold text-[#0e2445]">{labels.tasks}</h2>
          <p className="text-[14.5px] text-[#55657c]">{labels.tasksHint}</p>
        </div>

        {v.tasks.length === 0 ? <p className="rounded-xl border border-dashed border-[#c9d1de] px-3 py-3 text-[14.5px] text-[#55657c]">{labels.noTasksYet}</p> : (
          <ol className="space-y-2">
            {v.tasks.map((t, i) => (
              <li key={t.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#e1e5ec] border-s-[3px] border-s-[#c48f2a] bg-white px-3 py-2">
                <span className="w-6 shrink-0 text-center text-[13.5px] font-semibold text-[#7a5713]">{i + 1}</span>
                <span className="min-w-0 flex-1 text-[15px]">{t.available ? <TaskName t={t} locale={locale} /> : <span className="text-[#6b4c10]">{labels.unavailable}</span>}</span>
                <button type="button" aria-label={labels.moveUp} title={labels.moveUp} disabled={i === 0} onClick={() => set("tasks", moveItem(v.tasks, i, -1))} className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#1c4b8f] hover:bg-[#eef2f8] disabled:opacity-30">↑</button>
                <button type="button" aria-label={labels.moveDown} title={labels.moveDown} disabled={i === v.tasks.length - 1} onClick={() => set("tasks", moveItem(v.tasks, i, 1))} className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#1c4b8f] hover:bg-[#eef2f8] disabled:opacity-30">↓</button>
                <button type="button" aria-label={labels.remove} title={labels.remove} onClick={() => set("tasks", v.tasks.filter((_, j) => j !== i))} className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#8a2b1d] hover:bg-[#fbeeea]">✕</button>
                <details className="w-full ps-8">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[14px] font-semibold text-[#0e2445] underline-offset-2 hover:underline">{labels.note}{t.note ? <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#c48f2a]" /> : null}</summary>
                  <textarea dir="auto" rows={2} maxLength={MAX_NOTE_LENGTH} value={t.note ?? ""} placeholder={labels.notePlaceholder} aria-label={labels.note} onChange={(e) => set("tasks", v.tasks.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} className={`${inputCls} py-2`} />
                </details>
              </li>
            ))}
          </ol>
        )}

        <div className="rounded-2xl border border-[#e1e5ec] bg-[#fbfaf6] p-3">
          <label htmlFor="pl-search" className={label}>{labels.searchLabel}</label>
          <input id="pl-search" type="search" value={q} onChange={(e) => onQuery(e.target.value)} placeholder={labels.searchPlaceholder} className={inputCls} />
          <div aria-live="polite" className="mt-2">
            {searching ? <p className="text-[14px] text-[#55657c]">{labels.searching}</p> : null}
            {!searching && found && found.length === 0 ? <p className="text-[14px] text-[#55657c]">{labels.noResults}</p> : null}
            {found && found.length > 0 ? (
              <ul className="space-y-1.5">
                {found.map((o) => (
                  <li key={o.key} className="rounded-xl border border-[#e1e5ec] bg-white px-3 py-1.5">
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 text-[15px]"><TaskName t={{ ...o, available: true }} locale={locale} /></span>
                      <button type="button" onClick={() => showResources(o)} aria-expanded={open === o.key} className={`${secondary} !min-h-10 !px-3 text-[13.5px]`}>{labels.resources}</button>
                      <button type="button" onClick={() => add(o)} disabled={has(o.key)} className={`${primary} !min-h-10 !px-4 text-[14px]`}>{has(o.key) ? labels.added : labels.add}</button>
                    </div>
                    {open === o.key ? (
                      <div className="mt-1.5 border-t border-[#e1e5ec] pt-1.5">
                        {res[o.key] === "loading" ? <p className="text-[14px] text-[#55657c]">{labels.searching}</p> : null}
                        {Array.isArray(res[o.key]) && (res[o.key] as PickOption[]).length === 0 ? <p className="text-[14px] text-[#55657c]">{labels.noResults}</p> : null}
                        <ul className="space-y-1">
                          {Array.isArray(res[o.key]) ? (res[o.key] as PickOption[]).map((r) => (
                            <li key={r.key} className="flex items-center gap-2">
                              <span className="min-w-0 flex-1 text-[14.5px]"><TaskName t={{ ...r, available: true }} locale={locale} /></span>
                              <button type="button" onClick={() => add(r)} disabled={has(r.key)} className={`${secondary} !min-h-10 !px-3 text-[13.5px]`}>{has(r.key) ? labels.added : labels.add}</button>
                            </li>
                          )) : null}
                        </ul>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {shelf.length > 0 ? (
            <details className="mt-3">
              <summary className="inline-flex min-h-11 cursor-pointer items-center text-[14.5px] font-semibold text-[#1c4b8f] underline underline-offset-2">{labels.fromShelf}</summary>
              <ul className="mt-1 space-y-1.5">
                {shelf.map((o) => (
                  <li key={o.key} className="flex items-center gap-2 rounded-xl border border-[#e1e5ec] bg-white px-3 py-1.5">
                    <span className="min-w-0 flex-1 text-[15px]"><TaskName t={{ ...o, available: true }} locale={locale} /></span>
                    <button type="button" onClick={() => add(o)} disabled={has(o.key)} className={`${secondary} !min-h-10 !px-3 text-[13.5px]`}>{has(o.key) ? labels.added : labels.add}</button>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </section>

      <p role="alert" className="min-h-5 text-[14.5px] text-[#8a2b1d]">{err}</p>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={primary}>{labels.review}</button>
        <button type="button" onClick={() => router.push(initial.id ? `/learning/plans/${initial.id}` : "/learning/plans")} className={secondary}>{labels.cancel}</button>
      </div>
    </form>
  );
}
