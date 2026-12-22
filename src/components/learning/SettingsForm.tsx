"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { friendlyTimeZone } from "@/lib/learning-center/zone-name";

const subscribe = () => () => {};
function localZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone; }
  catch { return ""; }
}
// "America/New_York" reads as "New York"; the stored value is unchanged. Search still matches the region ("America").
const readable = friendlyTimeZone;

export interface SettingsLabels {
  tzSearch: string; tzSuggest: string; locationHint: string; weekHint: string;
  tz: string; location: string; diaspora: string; israel: string;
  week: string; sunday: string; monday: string;
  save: string; saved: string; failed: string;
}

export default function SettingsForm({
  initial,
  unset,
  zones,
  labels,
}: {
  initial: { timezone: string; location: string; week_starts_on: string };
  /** True until the member has saved settings: only then is the device's zone offered. */
  unset: boolean;
  zones: string[];
  labels: SettingsLabels;
}) {
  const detected = useSyncExternalStore(subscribe, unset ? localZone : () => "", () => "");
  const [find, setFind] = useState("");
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

  const needle = find.trim().toLowerCase().replace(/_/g, " ");
  // The chosen zone always stays listed, so filtering never changes the value by itself.
  const listed = needle ? zones.filter((z) => z === v.timezone || `${z.replace(/_/g, " ").replace(/\//g, " ")} ${readable(z)}`.toLowerCase().includes(needle)) : zones;
  const segment = (on: boolean) => `inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-[15px] ${on ? "border-[#0e2445] bg-[#0e2445] text-white" : "border-[#d9dee6] bg-white text-[#1b2430]"}`;
  const field = "mt-1 block min-h-11 w-full rounded-lg border border-[#d9dee6] bg-white px-3 text-[16px] text-[#1b2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";
  return (
    <form onSubmit={submit} className="grid max-w-xl gap-4">
      <div>
        <label htmlFor="lc-tz" className="text-[15px] font-semibold text-[#0e2445]">{labels.tz}</label>
        <input type="search" value={find} onChange={(e) => setFind(e.target.value)} aria-label={labels.tzSearch} placeholder={labels.tzSearch} aria-controls="lc-tz" className={field} />
        <select id="lc-tz" value={v.timezone} onChange={(e) => setV({ ...v, timezone: e.target.value })} className={field} dir="ltr">
          {listed.map((z) => <option key={z} value={z}>{readable(z)}</option>)}
        </select>
        {unset && detected && detected !== v.timezone && zones.includes(detected) ? (
          <button type="button" disabled={busy} className="mt-2 min-h-11 rounded-lg border border-[#c48f2a] px-3 text-[14px] text-[#0e2445]" onClick={() => setV({ ...v, timezone: detected })}>
            {labels.tzSuggest} <bdi>{readable(detected)}</bdi>
          </button>
        ) : null}
      </div>
      <fieldset>
        <legend className="text-[15px] font-semibold text-[#0e2445]">{labels.location}</legend>
        <p id="lc-loc-hint" className="text-[13.5px] text-[#55657c]">{labels.locationHint}</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {([["israel", labels.israel], ["diaspora", labels.diaspora]] as const).map(([value, text]) => (
            <label key={value} className={segment(v.location === value)}>
              <input type="radio" name="lc-loc" value={value} checked={v.location === value} aria-describedby="lc-loc-hint" onChange={() => setV({ ...v, location: value })} />
              {text}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-[15px] font-semibold text-[#0e2445]">{labels.week}</legend>
        <p id="lc-week-hint" className="text-[13.5px] text-[#55657c]">{labels.weekHint}</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {([["sunday", labels.sunday], ["monday", labels.monday]] as const).map(([value, text]) => (
            <label key={value} className={segment(v.week_starts_on === value)}>
              <input type="radio" name="lc-week" value={value} checked={v.week_starts_on === value} aria-describedby="lc-week-hint" onChange={() => setV({ ...v, week_starts_on: value })} />
              {text}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" aria-disabled={busy} className="inline-flex min-h-11 items-center rounded-full bg-[#0e2445] px-6 text-[15px] font-semibold text-white hover:bg-[#143765] aria-disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">{labels.save}</button>
        <p role="status" aria-live="polite" className={msg ? "text-[14.5px] text-[#35603c]" : "sr-only"}>{msg}</p>
      </div>
    </form>
  );
}
