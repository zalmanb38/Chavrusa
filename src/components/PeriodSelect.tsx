"use client";

import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";

/** Chooses the period a report covers. The choice lives in the address, so it can be bookmarked and survives a reload. */
export default function PeriodSelect({ label, value, options }: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();

  return (
    <label className="flex items-center gap-2.5 text-[14px] text-muted">
      {label}
      <select
        value={value}
        aria-busy={pending}
        onChange={(e) => {
          const next = e.target.value;
          start(() => router.replace(next ? `${pathname}?period=${next}` : pathname, { scroll: false }));
        }}
        className="min-h-11 rounded-sm border border-border bg-card px-3 py-2 text-[14.5px] text-foreground"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}
