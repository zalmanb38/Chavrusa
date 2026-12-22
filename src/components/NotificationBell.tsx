"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import NotificationIcon from "./NotificationIcon";

/** At most one refresh a minute, only when the tab becomes visible again. */
const MIN_REFRESH_MS = 60_000;

/**
 * The header bell. A plain link to /notifications, so it works before
 * hydration. `count` is null when the number could not be read: the bell
 * then says so (to assistive tech and with a small mark) instead of
 * pretending the inbox is empty. Zero shows no badge at all.
 *
 * Counts are server-rendered. There is no polling: the page re-reads when
 * the member comes back to the tab, at most once a minute, and every
 * action that already calls router.refresh() updates it too.
 */
export default function NotificationBell({ count }: { count: number | null }) {
  const t = useTranslations("InAppNotifications");
  const router = useRouter();
  const last = useRef(0);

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

  const unavailable = count === null;
  const label = unavailable
    ? t("bellUnavailable")
    : count > 0
      ? t("bellWithCount", { count })
      : t("bell");

  return (
    <Link
      href="/notifications"
      aria-label={label}
      title={label}
      className="relative inline-flex size-10 items-center justify-center text-foreground hover:text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <NotificationIcon kind="bell" className="size-[22px]" />
      {unavailable ? (
        <span aria-hidden="true" className="absolute end-1.5 top-1.5 size-2 rounded-full border border-background bg-muted" />
      ) : count > 0 ? (
        <span
          aria-hidden="true"
          className="absolute end-0 top-0.5 min-w-[18px] rounded-full bg-brass-tint px-1 text-center text-[12px] font-medium leading-[18px] text-brass-deep ring-2 ring-background"
        >
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
