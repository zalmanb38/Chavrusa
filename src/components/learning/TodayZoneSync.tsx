"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";

/**
 * For a member who has not saved a time zone: tell the page the date where their browser is, once, as ?d=YYYY-MM-DD.
 * Renders nothing. The date is not stored anywhere.
 */
export default function TodayZoneSync() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    const n = new Date();
    const d = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
    router.replace(`${pathname}?d=${d}`, { scroll: false });
  }, [router, pathname]);
  return null;
}
