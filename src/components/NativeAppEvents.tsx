"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { onAppResume, onBackButton, onDeepLink } from "@/lib/native/bridge";

/** A returning app refreshes at most this often, so a quick app switch costs nothing. */
const MIN_REFRESH_GAP_MS = 60_000;

/**
 * Invisible. In the native app: opens the page named by a tapped link or
 * notification (only our own allow-listed sections, see lib/native/deep-links.ts),
 * makes Android's back button walk back through pages, and refreshes the page
 * when the app returns to the foreground. In a normal browser it does nothing.
 */
export default function NativeAppEvents() {
  const router = useRouter();
  const lastRefresh = useRef(0);
  useEffect(() => onDeepLink((path) => router.push(path)), [router]);
  useEffect(
    () => onBackButton(() => window.history.back(), () => window.history.length > 1),
    [],
  );
  useEffect(
    () =>
      onAppResume(() => {
        const now = Date.now();
        if (now - lastRefresh.current < MIN_REFRESH_GAP_MS) return;
        lastRefresh.current = now;
        router.refresh();
      }),
    [router],
  );
  return null;
}
