"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * A date (and optionally a time) shown in the viewer's own time zone. The server render uses UTC so the markup is the
 * same on both sides; once the page is live in the browser it switches to the local reading.
 */
export default function LocalDateTime({
  iso,
  locale,
  withTime = true,
  weekday = false,
}: {
  iso: string;
  locale: string;
  withTime?: boolean;
  /** Adds the short weekday ("Wed, Dec 23, 2026, 7:32 AM"). */
  weekday?: boolean;
}) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  const options: Intl.DateTimeFormatOptions = weekday
    ? { weekday: "short", year: "numeric", month: "short", day: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}) }
    : withTime
      ? { dateStyle: "medium", timeStyle: "short" }
      : { dateStyle: "medium" };
  const text = new Intl.DateTimeFormat(locale, inBrowser ? options : { ...options, timeZone: "UTC", timeZoneName: "short" }).format(
    new Date(iso),
  );
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}
