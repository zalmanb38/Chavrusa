"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import EmailChangeCard from "@/components/EmailChangeCard";

/**
 * Fallback for when Supabase reports the first confirmation in the URL
 * fragment, which the server never sees. Reads it in the browser: the
 * "accepted" message shows the pending card; anything else goes to the
 * usual sign-in recovery screen, so a dead link is never shown as success.
 */
const noop = () => () => {};

function hashAccepted(): boolean {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  if (hash.has("error") || hash.has("error_code") || hash.has("error_description")) return false;
  const message = hash.get("message") ?? "";
  return message.length < 300 && /confirmation link accepted/i.test(message);
}

export default function EmailChangeCheck() {
  const t = useTranslations("EmailChange");
  const locale = useLocale();
  // The fragment exists only in the browser; the server render shows nothing.
  const accepted = useSyncExternalStore(noop, hashAccepted, () => true);
  const isClient = useSyncExternalStore(noop, () => true, () => false);

  useEffect(() => {
    if (isClient && !accepted) {
      window.location.replace(`/${locale}/login?error=auth_callback_failed#`);
    }
  }, [isClient, accepted, locale]);

  if (!isClient || !accepted) return null;
  return <EmailChangeCard title={t("pendingTitle")} body={t("pendingBody")} />;
}
