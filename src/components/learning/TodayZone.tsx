"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { usePathname } from "@/i18n/navigation";
import { useBrowserTimeZone } from "@/lib/browser-time-zone";
import { friendlyTimeZone } from "@/lib/learning-center/zone-name";

export interface TodayZoneLabels { prompt: string; save: string; notNow: string; failed: string }

/**
 * For a member who has NOT saved a time zone. It (1) tells the page the date where the browser is, once, as ?d=YYYY-MM-DD,
 * so today is right in the meantime (not stored), and (2) offers to save the browser's zone as their time zone. Nothing is
 * saved without the member pressing the button; "Not now" hides the offer until the next visit.
 */
export default function TodayZone({ needsDate, location, weekStartsOn, labels }: { needsDate: boolean; location: string; weekStartsOn: string; labels: TodayZoneLabels }) {
  const router = useRouter();
  const pathname = usePathname();
  const zone = useBrowserTimeZone() ?? null;
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (needsDate) {
      const n = new Date();
      const d = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
      router.replace(`${pathname}?d=${d}`, { scroll: false });
    }
  }, [needsDate, router, pathname]);

  if (!zone || hidden) return null;

  async function save() {
    if (busy || !zone) return;
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/learning/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timezone: zone, location, week_starts_on: weekStartsOn }) });
      if (res.ok) { setHidden(true); router.replace(pathname, { scroll: false }); router.refresh(); } else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const [before, after] = labels.prompt.split("{zone}");
  return (
    <div role="region" aria-live="polite" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[rgba(196,143,42,.42)] bg-[#fbf3df] px-4 py-2 text-[14.5px] text-[#6b4c10]">
      <p>{before}<bdi dir="ltr" className="font-semibold">{friendlyTimeZone(zone)}</bdi>{after}</p>
      <button type="button" onClick={save} aria-disabled={busy} className="inline-flex min-h-11 items-center rounded-full bg-[#0e2445] px-4 text-[14.5px] font-semibold text-white hover:bg-[#143765] aria-disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">{labels.save}</button>
      <button type="button" onClick={() => setHidden(true)} className="inline-flex min-h-11 items-center px-2 text-[14.5px] font-semibold text-[#1c4b8f] underline underline-offset-2">{labels.notNow}</button>
      {failed ? <p role="alert" className="basis-full text-[#8a2b1d]">{labels.failed}</p> : null}
    </div>
  );
}
