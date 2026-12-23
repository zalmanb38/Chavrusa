"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { hasAuthCookie } from "@/components/SessionNav";

/**
 * The same link as YourDataLink, for pages that are built once for everyone
 * (the privacy policy). The page cannot know who is reading, so:
 *   - no auth cookie: `anonShows` (the Learning Center is on), decided on the server without any session;
 *   - an auth cookie: ask /api/privacy/data-link, which hides the link only when the learning tables do not exist.
 * A failed answer shows the link, because hiding a data right on a transient error is the worse mistake.
 */
export default function YourDataLinkClient({ anonShows, className = "", linkClassName }: { anonShows: boolean; className?: string; linkClassName: string }) {
  const t = useTranslations("Learning");
  const [member, setMember] = useState<boolean | null>(null);
  const [show, setShow] = useState<boolean | null>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!hasAuthCookie(document.cookie)) {
        setMember(false);
        return;
      }
      setMember(true);
      try {
        const res = await fetch("/api/privacy/data-link", { cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(5000) });
        const body = res.ok ? await res.json() : null;
        setShow(body ? Boolean(body.show) : true);
      } catch {
        setShow(true);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const visible = member === null ? anonShows : member ? show === true : anonShows;
  if (!visible) return null;
  return (
    <p className={className}>
      <Link href="/learning/your-data" className={linkClassName}>
        {t("yourDataH")}
      </Link>
    </p>
  );
}
