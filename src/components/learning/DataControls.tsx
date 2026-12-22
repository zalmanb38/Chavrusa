"use client";

import { printRecord, type Labels } from "./printRecord";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export interface DataLabels {
  print: { action: string; locale: string; labels: Labels };
  exportBtn: string; deleteBtn: string; confirm: string; yes: string; cancel: string; done: string; failed: string;
}

/**
 * A member's own download and delete-all. Both report honestly: a failed download or delete says so (the download is
 * fetched first, so an error is never saved to disk as if it were the member's data), and the confirmation moves
 * keyboard focus to itself and gives it back when closed.
 */
export default function DataControls({ labels }: { labels: DataLabels }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);

  useEffect(() => {
    if (asking) cancelRef.current?.focus();
    else if (wasAsking.current) deleteRef.current?.focus();
    wasAsking.current = asking;
  }, [asking]);

  async function print() {
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      await printRecord(labels.print.labels, labels.print.locale);
    } catch {
      setMsg(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/learning/export", { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error("export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "my-learning-data.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setMsg(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  async function wipe() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/learning/data", { method: "DELETE" });
      setMsg(res.ok ? labels.done : labels.failed);
      setAsking(false);
      if (res.ok) router.refresh();
    } catch {
      setMsg(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  const pill = "inline-flex min-h-11 items-center rounded-full border px-5 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] aria-disabled:opacity-60";
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={print} aria-disabled={busy} className={`${pill} border-[#0e2445] bg-[#0e2445] text-white`}>{labels.print.action}</button>
        <button type="button" onClick={download} aria-disabled={busy} className={`${pill} border-[#0e2445] text-[#0e2445] hover:bg-[#eef1f6]`}>{labels.exportBtn}</button>
        {asking ? null : (
          <button ref={deleteRef} type="button" onClick={() => { setAsking(true); setMsg(""); }} className={`${pill} border-[#9b2c2c] text-[#9b2c2c] hover:bg-[#fbeeee]`}>{labels.deleteBtn}</button>
        )}
      </div>
      {asking ? (
        <div
          role="alertdialog"
          aria-label={labels.deleteBtn}
          aria-describedby="learning-delete-confirm"
          onKeyDown={(e) => { if (e.key === "Escape") setAsking(false); }}
          className="rounded-xl border border-[#9b2c2c] bg-[#fbeeee] p-4"
        >
          <p id="learning-delete-confirm" className="text-[15px] text-[#1b2430]">{labels.confirm}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={wipe} aria-disabled={busy} className={`${pill} border-[#9b2c2c] bg-[#9b2c2c] text-white`}>{labels.yes}</button>
            <button ref={cancelRef} type="button" onClick={() => setAsking(false)} className={`${pill} border-[#d9dee6] bg-white text-[#0e2445]`}>{labels.cancel}</button>
          </div>
        </div>
      ) : null}
      <p role="status" aria-live="polite" className={msg ? "text-[14.5px] text-[#55657c]" : "sr-only"}>{msg}</p>
    </div>
  );
}
