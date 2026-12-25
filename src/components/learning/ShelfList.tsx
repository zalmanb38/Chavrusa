"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ShelfStatus } from "@/lib/learning-center/shelf";

export interface ShelfEntry {
  id: string;
  status: ShelfStatus;
  note: string;
  /** Already resolved on the server; null title means the item is no longer in the Library. */
  available: boolean;
  kindLabel: string;
  hebrew: string | null;
  latin: string;
  detail: string;
  href: string | null;
  external: boolean;
  chavrusaHref: string | null;
}

export interface ShelfLabels {
  statusLabel: string;
  statuses: Record<ShelfStatus, string>;
  noteLabel: string;
  notePlaceholder: string;
  noteSave: string;
  noteSaved: string;
  remove: string;
  open: string;
  unavailable: string;
  failed: string;
  findChavrusa: string;
  removeConfirm: string;
}

const STATUS_STYLE: Record<ShelfStatus, string> = {
  saved: "border-[#d9dee6] bg-[#f4f6fa] text-[#0e2445]",
  learning: "border-[#c48f2a] bg-[#fbf3df] text-[#6b4c10]",
  done: "border-[#35603c] bg-[#e9f2ea] text-[#2a4d30]",
};

function Row({ entry, labels, locale }: { entry: ShelfEntry; labels: ShelfLabels; locale: string }) {
  const router = useRouter();
  const [status, setStatus] = useState(entry.status);
  const [note, setNote] = useState(entry.note);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  async function patch(body: Record<string, string>, ok: string) {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    try {
      const res = await fetch("/api/learning/shelf", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id, ...body }) });
      // Gone already (removed in another tab, say): reload the list so it stops offering it.
      if (res.status === 404) router.refresh();
      if (!res.ok) throw new Error("failed");
      setFeedback(ok);
      router.refresh();
    } catch {
      // Never leave a status on screen that was not stored. A typed note is kept, so it can be tried again.
      if ("status" in body) setStatus(entry.status);
      setFeedback(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    // Removing also discards the private note, which cannot be recovered.
    if (entry.note && !window.confirm(labels.removeConfirm)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/learning/shelf?id=${encodeURIComponent(entry.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("failed");
      router.refresh();
    } catch {
      setFeedback(labels.failed);
      setBusy(false);
    }
  }

  const he = locale === "he";
  return (
    <li dir={he ? "rtl" : "ltr"} className="rounded-lg border border-[#e1e5ec] border-s-[3px] border-s-[#c48f2a] bg-white px-3.5 py-1.5 shadow-[0_1px_4px_rgba(14,36,69,.05)]">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
          <h2 className={entry.hebrew || entry.latin ? "leading-snug" : "sr-only"}>
            {entry.hebrew ? <span lang="he" className="me-2 font-serif text-[19px] font-bold text-[#0e2445]">{entry.hebrew}</span> : null}
            {entry.hebrew ? (he ? null : <span className="sr-only"> {entry.latin}</span>) : <bdi className="text-[15.5px] font-semibold text-[#1b2430]">{entry.latin}</bdi>}
          </h2>
          <p className="text-[13.5px] text-[#55657c]">
            <span className="font-semibold uppercase tracking-[0.1em] text-[#7a5713]">{entry.kindLabel}</span>
            {entry.detail ? <> · <bdi>{entry.detail}</bdi></> : null}
          </p>
          {entry.available ? null : <p className="mt-1 inline-block rounded border border-dashed border-[#7a5713] px-2 py-0.5 text-[13.5px] text-[#6b4c10]">{labels.unavailable}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`st-${entry.id}`}>{labels.statusLabel}</label>
          <select
            id={`st-${entry.id}`}
            value={status}
            aria-disabled={busy}
            onChange={(e) => { if (busy) return; const v = e.target.value as ShelfStatus; setStatus(v); void patch({ status: v }, ""); }}
            className={`min-h-10 rounded-full border px-3 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${STATUS_STYLE[status]}`}
          >
            {(Object.keys(labels.statuses) as ShelfStatus[]).map((s) => (
              <option key={s} value={s}>{labels.statuses[s]}</option>
            ))}
          </select>
          {entry.available && entry.href ? (
            entry.external ? (
              <a href={entry.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center rounded-full bg-[#0e2445] px-4 text-[14px] font-semibold text-white hover:bg-[#143765] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">{labels.open}<span className="sr-only"> ↗</span></a>
            ) : (
              <a href={`/${locale}${entry.href}`} className="inline-flex min-h-10 items-center rounded-full bg-[#0e2445] px-4 text-[14px] font-semibold text-white hover:bg-[#143765] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">{labels.open}</a>
            )
          ) : null}
          <button type="button" onClick={remove} aria-disabled={busy} className="inline-flex min-h-10 items-center rounded-full border border-[#d9dee6] bg-white px-3 text-[14px] text-[#55657c] hover:border-[#9b2c2c] hover:text-[#9b2c2c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">{labels.remove}</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5">
      <details className="open:basis-full">
        <summary className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-[14px] font-semibold text-[#0e2445] underline-offset-2 hover:underline">{labels.noteLabel}{entry.note ? <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#c48f2a]" /> : null}</summary>
        <div className="pb-1">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder={labels.notePlaceholder}
            aria-label={labels.noteLabel}
            className="w-full rounded-lg border border-[#d9dee6] bg-white px-3 py-2 text-[15px] text-[#1b2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]"
          />
          <button type="button" aria-disabled={busy || note.trim() === entry.note} onClick={() => { if (note.trim() !== entry.note) void patch({ note }, labels.noteSaved); }} className="mt-1 inline-flex min-h-11 items-center rounded-full border border-[#0e2445] px-5 text-[14.5px] font-semibold text-[#0e2445] aria-disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">{labels.noteSave}</button>
        </div>
      </details>
      {entry.chavrusaHref ? (
        <a href={`/${locale}${entry.chavrusaHref}`} className="inline-flex min-h-8 items-center text-[14px] font-semibold text-[#1c4b8f] underline underline-offset-2">{labels.findChavrusa}</a>
      ) : null}
      </div>
      <p role="status" aria-live="polite" className={feedback ? "text-[13.5px] text-[#55657c]" : "sr-only"}>{feedback}</p>
    </li>
  );
}

export default function ShelfList({ entries, labels, locale }: { entries: ShelfEntry[]; labels: ShelfLabels; locale: string }) {
  return (
    <ul className="grid gap-2">
      {entries.map((e) => (
        <Row key={e.id} entry={e} labels={labels} locale={locale} />
      ))}
    </ul>
  );
}
