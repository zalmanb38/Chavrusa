"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import ErrorNote from "@/components/ErrorNote";
import AuthCard from "@/components/AuthCard";
import PageMasthead, { MASTHEAD_PHOTOS } from "@/components/PageMasthead";

export default function ForgotPasswordPage() {
  const t = useTranslations("Auth");
  const locale = useLocale();

  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(
      email,
      {
        // Locale-prefixed on purpose. Every route here lives under /[locale],
        // so a bare /reset-password gets redirected by the proxy — an extra
        // hop that can strip the token off the URL before the page reads it.
        // Landing directly on the final path avoids the redirect entirely.
        redirectTo: `${window.location.origin}/${locale}/reset-password`,
      },
    );

    setLoading(false);

    if (resetError) {
      setError(resetError.message || t("genericError"));
      return;
    }

    setSent(true);
  }

  return (
    <>
      <PageMasthead src={MASTHEAD_PHOTOS.auth} width="form" priority>
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
          {t("forgotPasswordTitle")}
        </h1>
      </PageMasthead>

      <AuthCard
        intro={sent ? undefined : t("forgotPasswordSubtitle")}
        footer={
          <Link href="/login" className="font-medium text-primary underline">
            {t("backToLogin")}
          </Link>
        }
      >
        {sent ? (
          <p className="text-sm text-accent">{t("resetLinkSent")}</p>
        ) : (
          <form onSubmit={handleSubmit} className="form-roles flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm">
              {t("email")}
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-xl border border-border bg-transparent px-3.5 py-2.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
              />
            </label>

            {error && <ErrorNote>{error}</ErrorNote>}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 rounded-sm bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {t("sendResetLink")}
            </button>
          </form>
        )}
      </AuthCard>
    </>
  );
}
