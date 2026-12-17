"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * The viewer's own IANA zone, or undefined on the server and during
 * hydration.
 *
 * next-intl's client provider hands every client component the SERVER's
 * zone (UTC on Vercel), so `format.dateTime(...)` in a client component shows
 * a session's UTC time to everyone. Passing this as the `timeZone` option
 * formats it in the viewer's zone instead; undefined falls back to the
 * provider's zone for the first server render only.
 */
export function useBrowserTimeZone(): string | undefined {
  return useSyncExternalStore(
    subscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => undefined,
  );
}
