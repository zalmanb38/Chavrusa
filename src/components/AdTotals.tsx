"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { countRegistration, countVisit, eraseExpired, forgetCountedAccount } from "@/lib/attribution/browser";

/** Aggregate advertising totals; see lib/attribution. Rendered only while measuring is switched on. Shows nothing. */
export default function AdTotals({ newAccount }: { newAccount: boolean }) {
  const pathname = usePathname();

  useEffect(() => {
    // A page the browser prepares in advance is not a visit until it is shown.
    if (!(document as Document & { prerendering?: boolean }).prerendering) return countVisit();
    document.addEventListener("prerenderingchange", countVisit, { once: true });
    return () => document.removeEventListener("prerenderingchange", countVisit);
  }, []);

  useEffect(() => {
    eraseExpired();
    if (newAccount) void countRegistration();
    else forgetCountedAccount();
  }, [newAccount, pathname]);

  return null;
}
