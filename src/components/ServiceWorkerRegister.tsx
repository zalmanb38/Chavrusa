"use client";

import { useEffect } from "react";

/** Registers /sw.js (static-asset cache + inert push handlers). No UI. */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}
