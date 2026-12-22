"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

const TABS = [
  { href: "/admin", key: "dashboardTitle", queue: null },
  { href: "/admin/reports", key: "reportsTitle", queue: "reports" },
  { href: "/admin/photos", key: "photosTitle", queue: "photos" },
  { href: "/admin/matches", key: "matchesTitle", queue: null },
  { href: "/admin/messages", key: "messagesTitle", queue: "messages" },
  { href: "/admin/users", key: "usersTitle", queue: null },
  { href: "/admin/blocks", key: "blocksTitle", queue: null },
  { href: "/admin/visits", key: "visitsTitle", queue: null },
] as const;

export interface AdminQueueCounts {
  reports: number;
  photos: number;
  messages: number;
}

/**
 * The admin tabs, with the three queues carrying their count.
 *
 * The counts ride in the nav rather than only on the dashboard because
 * the one person who reads this area needs to know what is waiting from
 * wherever they happen to be, not after a trip back to the dashboard.
 */
export default function AdminNav({ counts, showVisits = false }: { counts?: AdminQueueCounts; showVisits?: boolean }) {
  const t = useTranslations("Admin");
  const pathname = usePathname();

  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto border-b border-border pb-px">
      {TABS.filter((tab) => tab.href !== "/admin/visits" || showVisits).map((tab) => {
        // Profile detail pages hang off the user list, so keep Users lit
        // while drilled into one.
        const active =
          tab.href === "/admin"
            ? pathname === "/admin"
            : pathname.startsWith(tab.href) ||
              (tab.href === "/admin/users" &&
                pathname.startsWith("/admin/profiles"));

        const waiting = tab.queue && counts ? counts[tab.queue] : 0;

        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-1.5 text-sm transition-colors ${
              active
                ? "border-primary font-medium text-foreground"
                : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            {t(tab.key)}
            {waiting > 0 && (
              <span className="bg-brass-tint px-1.5 text-[12px] leading-5 text-brass-deep tabular-nums">
                {waiting}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
