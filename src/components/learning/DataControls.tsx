"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export interface DataLabels {
  exportBtn: string; deleteBtn: string; confirm: string; yes: string; cancel: string; done: string; failed: string;
}

export default function DataControls({ labels }: { labels: DataLabels }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function wipe() {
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

  const pill = "inline-flex min-h-11 items-center rounded-full border px-5 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-3">
        <a href="/api/learning/export" download className={`${pill} border-[#0e2445] text-[#0e2445] hover:bg-[#eef1f6]`}>{labels.exportBtn}</a>
        {asking ? null : (
          <button type="button" onClick={() => { setAsking(true); setMsg(""); }} className={`${pill} border-[#9b2c2c] text-[#9b2c2c] hover:bg-[#fbeeee]`}>{labels.deleteBtn}</button>
        )}
      </div>
      {asking ? (
        <div role="alertdialog" aria-label={labels.deleteBtn} className="rounded-xl border border-[#9b2c2c] bg-[#fbeeee] p-4">
          <p className="text-[15px] text-[#1b2430]">{labels.confirm}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={wipe} disabled={busy} className={`${pill} border-[#9b2c2c] bg-[#9b2c2c] text-white`}>{labels.yes}</button>
            <button type="button" onClick={() => setAsking(false)} className={`${pill} border-[#d9dee6] bg-white text-[#0e2445]`}>{labels.cancel}</button>
          </div>
        </div>
      ) : null}
      <p role="status" aria-live="polite" className={msg ? "text-[14.5px] text-[#55657c]" : "sr-only"}>{msg}</p>
    </div>
  );
}
