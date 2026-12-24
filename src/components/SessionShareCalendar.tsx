"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { SITE_URL } from "@/lib/site";
import { shareLink } from "@/lib/native/bridge";
import { buildIcsCalendar } from "@/lib/calendar/ics";

export interface CalendarSlot {
  /** Stable id: the session id, or series id + local date. */
  uid: string;
  startUtc: string;
  endUtc: string;
}

/**
 * "Share" and "Add to Calendar" for a confirmed session or a weekly seder.
 *
 * Privacy: Share sends only the site's front door, never a member, match or
 * conversation link. The calendar event is titled with the site's name alone;
 * no partner name, contact detail, meeting link or place is put in the file.
 * Start and end are absolute UTC instants, so each device shows them in its
 * own zone and clock changes were already resolved when the slots were made.
 */
export default function SessionShareCalendar({ slots, fileName }: { slots: CalendarSlot[]; fileName: string }) {
  const t = useTranslations("Share");
  const common = useTranslations("Common");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function share() {
    if (await shareLink({ title: common("appName"), url: SITE_URL })) return;
    try {
      await navigator.clipboard.writeText(SITE_URL);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 4000);
    } catch {
      /* nothing more to try */
    }
  }

  function addToCalendar() {
    if (slots.length === 0) return;
    const ics = buildIcsCalendar(
      slots.map((s) => ({
        uid: s.uid,
        title: common("appName"),
        startsAt: new Date(s.startUtc),
        endsAt: new Date(s.endUtc),
      })),
    );
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  const btn =
    "flex min-h-11 w-fit items-center gap-1.5 rounded-sm text-[13.5px] text-muted underline-offset-4 hover:underline";
  return (
    <div className="flex flex-col">
    <div className="flex flex-wrap items-center gap-x-4">
      <button type="button" onClick={share} className={btn} aria-label={t("shareButton")}>
        <svg viewBox="0 0 24 24" fill="none" className="size-4" aria-hidden="true">
          <circle cx="18" cy="5" r="2.6" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="6" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="18" cy="19" r="2.6" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8.4 13.3 15.6 17.7M15.6 6.3 8.4 10.7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        {t("shareButton")}
      </button>
      {slots.length > 0 && (
        <button type="button" onClick={addToCalendar} className={btn} aria-label={t("addToCalendar")}>
          <svg viewBox="0 0 24 24" fill="none" className="size-4" aria-hidden="true">
            <rect x="3.5" y="5" width="17" height="15" rx="2" stroke="currentColor" strokeWidth="1.8" />
            <path d="M3.5 10h17M8 3v4M16 3v4M12 13v4M10 15h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          {t("addToCalendar")}
        </button>
      )}
      <span role="status" aria-live="polite" className="text-[13px] text-muted">{copied && t("copied")}</span>
    </div>
      {slots.length > 0 && <p className="text-[12.5px] leading-snug text-muted">{t("calendarNote")}</p>}
    </div>
  );
}
