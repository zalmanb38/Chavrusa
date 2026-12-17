"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export interface SettingsLabels {
  tz: string; location: string; diaspora: string; israel: string;
  week: string; sunday: string; monday: string;
  save: string; saved: string; failed: string;
}

export default function SettingsForm({
  initial,
  zones,
  labels,
}: {
  initial: { timezone: string; location: string; week_starts_on: string };
  zones: string[];
  labels: SettingsLabels;
}) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  // "Delete my learning data" refreshes this page underneath the form: show what is stored now, not what used to be.
  const stored = `${initial.timezone}|${initial.location}|${initial.week_starts_on}`;
  const [from, setFrom] = useState(stored);
  if (from !== stored) {
    setFrom(stored);
    if (stored !== `${v.timezone}|${v.location}|${v.week_starts_on}`) {
      setV(initial);
      setMsg("");
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/learning/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
      setMsg(res.ok ? labels.saved : labels.failed);
      if (res.ok) router.refresh();
    } catch {
      setMsg(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  const field = "mt-1 block min-h-11 w-full rounded-lg border border-[#d9dee6] bg-white px-3 text-[16px] text-[#1b2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";
  return (
    <form onSubmit={submit} className="grid max-w-xl gap-5">
      <div>
        <label htmlFor="lc-tz" className="text-[15px] font-semibold text-[#0e2445]">{labels.tz}</label>
        <select id="lc-tz" value={v.timezone} onChange={(e) => setV({ ...v, timezone: e.target.value })} className={field} dir="ltr">
          {zones.map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="lc-loc" className="text-[15px] font-semibold text-[#0e2445]">{labels.location}</label>
        <select id="lc-loc" value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} className={field}>
          <option value="diaspora">{labels.diaspora}</option>
          <option value="israel">{labels.israel}</option>
        </select>
      </div>
      <div>
        <label htmlFor="lc-week" className="text-[15px] font-semibold text-[#0e2445]">{labels.week}</label>
        <select id="lc-week" value={v.week_starts_on} onChange={(e) => setV({ ...v, week_starts_on: e.target.value })} className={field}>
          <option value="sunday">{labels.sunday}</option>
          <option value="monday">{labels.monday}</option>
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" aria-disabled={busy} className="inline-flex min-h-11 items-center rounded-full bg-[#0e2445] px-6 text-[15px] font-semibold text-white hover:bg-[#143765] aria-disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">{labels.save}</button>
        <p role="status" aria-live="polite" className={msg ? "text-[14.5px] text-[#35603c]" : "sr-only"}>{msg}</p>
      </div>
    </form>
  );
}
