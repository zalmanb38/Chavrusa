"use client";

import { usePathname } from "@/i18n/navigation";
import { Link } from "@/i18n/navigation";
import MobileTabIcon from "./MobileTabIcon";
import type { ComponentProps } from "react";

export interface MobileTabItem {
  href: string;
  label: string;
  icon: ComponentProps<typeof MobileTabIcon>["kind"];
  badge?: number;
  badgeLabel?: string;
}

/**
 * The compact bottom navigation bar shown only on phone-width screens
 * (`sm:hidden` — tablets and up keep the header's own links). It carries
 * the small set of sections used most, so reaching them never needs the
 * hamburger disclosure. Every label here is an existing header string,
 * just shown under its icon instead of beside it — no new copy.
 */
export default function MobileTabBar({ items }: { items: MobileTabItem[] }) {
  const pathname = usePathname();

  return (
    <nav className="mobile-tab-bar fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-background sm:hidden">
      {items.map((item) => {
        const current =
          item.href.startsWith("/") &&
          !item.href.includes("#") &&
          (pathname === item.href || pathname.startsWith(`${item.href}/`));

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={`relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] leading-tight ${
              current ? "text-primary" : "text-slate-600 dark:text-slate-300"
            }`}
          >
            <MobileTabIcon kind={item.icon} className="size-[22px]" />
            <span className="max-w-full truncate">{item.label}</span>
            {!!item.badge && item.badge > 0 && (
              <span
                aria-label={item.badgeLabel}
                className="absolute end-[18%] top-1 min-w-[16px] rounded-full bg-brass-tint px-1 text-center text-[10px] font-medium leading-[16px] text-brass-deep"
              >
                {item.badge > 99 ? "99+" : item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
