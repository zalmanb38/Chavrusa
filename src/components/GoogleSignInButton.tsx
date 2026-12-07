"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { authCallbackUrl } from "@/lib/auth-return";
import { createClient } from "@/lib/supabase/client";

export default function GoogleSignInButton({
  next = "/profile",
  onError,
}: {
  /** Where to land after the round-trip; the browse wall sends /browse. */
  next?: string;
  onError: () => void;
}) {
  const t = useTranslations("Auth");

  const locale = useLocale();
  const pending = useRef(false);
  const [loading, setLoading] = useState(false);

  async function handleClick() {
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: authCallbackUrl(window.location.origin, next, locale, "google"),
          skipBrowserRedirect: true,
        },
      });
      if (!error && data.url) {
        window.location.assign(data.url);
        return;
      }
    } catch {
      // A failed initiation uses the same recovery message as the callback.
    }
    pending.current = false;
    setLoading(false);
    onError();
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-sm border border-border px-4 py-2.5 text-sm font-medium hover:bg-foreground/5 disabled:opacity-50"
      >
        <svg viewBox="0 0 18 18" className="h-4 w-4" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.57 2.7-3.88 2.7-6.62Z"
          />
          <path
            fill="#34A853"
            d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.84.86-3.06.86-2.35 0-4.34-1.59-5.05-3.72H.95v2.33A9 9 0 0 0 9 18Z"
          />
          <path
            fill="#FBBC05"
            d="M3.95 10.7A5.4 5.4 0 0 1 3.66 9c0-.59.1-1.16.29-1.7V4.97H.95A9 9 0 0 0 0 9c0 1.45.35 2.83.95 4.03l3-2.33Z"
          />
          <path
            fill="#EA4335"
            d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .95 4.97l3 2.33C4.66 5.17 6.65 3.58 9 3.58Z"
          />
        </svg>
        {t("continueWithGoogle")}
      </button>

      {/* Directly under the button, because the question it answers —
          what does Google hand over — is asked at the moment of
          pressing it, not on a policy page. */}
      <p className="text-xs text-muted">{t("googleDataNote")}</p>
    </div>
  );
}
