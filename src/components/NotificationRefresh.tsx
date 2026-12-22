"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";

/** At most one refresh a minute from a tab coming back into view. */
const MIN_REFRESH_MS = 60_000;

/**
 * Keeps the header count fresh without polling. Rendered ONCE (the header
 * holds two bells, so a listener inside the bell would refresh twice).
 *
 * - Coming back to the tab re-reads, at most once a minute.
 * - Navigating TO /notifications from elsewhere re-reads, because Next.js
 *   does not re-render the shared layout on in-site navigation and the
 *   bell would otherwise lag the page it links to.
 * - Actions that already call router.refresh() update it too.
 */
export default function NotificationRefresh() {
  const router = useRouter();
  const pathname = usePathname();
  const last = useRef(0);
  const previous = useRef<string | null>(null);

  useEffect(() => {
    last.current = Date.now();
    function onVisible() {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last.current < MIN_REFRESH_MS) return;
      last.current = Date.now();
      router.refresh();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  useEffect(() => {
    if (previous.current !== null && previous.current !== pathname && pathname === "/notifications") {
      last.current = Date.now();
      router.refresh();
    }
    previous.current = pathname;
  }, [pathname, router]);

  return null;
}
