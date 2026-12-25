"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { authCallbackUrl, authLocale, authReturnPath, localizedAuthPath } from "@/lib/auth-return";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import ErrorNote from "@/components/ErrorNote";
import PasswordField from "@/components/PasswordField";
import PageMasthead, { MASTHEAD_PHOTOS } from "@/components/PageMasthead";
import AuthCard from "@/components/AuthCard";

export default function LoginPage() {
  const t = useTranslations("Auth");
  const router = useRouter();
  const locale = useLocale();
  // The browse wall sends people here with where they were going; without
  // this they'd sign in and land somewhere they never asked for.
  const searchParams = useSearchParams();
  const next = authReturnPath(searchParams.get("next"));

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);

  const [callbackDismissed, setCallbackDismissed] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendAcknowledged, setResendAcknowledged] = useState(false);
  const resendInFlight = useRef(false);
  const callbackFailed = searchParams.get("error") === "auth_callback_failed";
  const flow = searchParams.get("flow");
  const callbackMessage = callbackFailed && !callbackDismissed
    ? t(flow === "google" ? "googleRecoveryError"
      : flow === "confirmation" ? (searchParams.get("verified") === "maybe" ? "confirmationSignInIncomplete" : "confirmationRecoveryError") : "genericError")
    : null;

  async function resendConfirmation(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (resendInFlight.current) return;
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    if (!email) return;

    resendInFlight.current = true;
    setResending(true);
    setResendAcknowledged(false);
    try {
      const supabase = createClient();
      await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: authCallbackUrl(window.location.origin, next, locale, "confirmation") },
      });
    } catch {
      // Use the same acknowledgment for every outcome. Supabase enforces
      // its resend limits, and the UI must not reveal account status.
    } finally {
      setResendAcknowledged(true);
      setResending(false);
      resendInFlight.current = false;
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    setError(null);
    setCallbackDismissed(true);

    // Read from the form, not from React state: autofill can fill a field
    // without React hearing about it, which would send an empty password.
    const fields = new FormData(e.currentTarget);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");

    submitting.current = true;
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        setError(signInError.message || t("genericError"));
        return;
      }

      router.push(localizedAuthPath(next, authLocale(locale)));
      router.refresh();
    } catch {
      setError(t("genericError"));
    } finally {
      setLoading(false);
      submitting.current = false;
    }
  }

  return (
    <>
      <PageMasthead src={MASTHEAD_PHOTOS.auth} width="form" priority>
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">{t("loginTitle")}</h1>
      </PageMasthead>

      <AuthCard
        footer={
          <>
            {t("noAccount")}{" "}
            <Link href={`/signup?next=${encodeURIComponent(next)}`} className="font-medium text-primary underline">
              {t("signupLink")}
            </Link>
          </>
        }
      >
        <GoogleSignInButton next={next} onError={() => {
          setCallbackDismissed(true);
          setError(t("googleRecoveryError"));
        }} />
        {(error || callbackMessage) && <ErrorNote>{error ?? callbackMessage}</ErrorNote>}

        {callbackFailed && flow === "confirmation" && (
          <form onSubmit={resendConfirmation} className="flex flex-col gap-3 border-b border-border pb-4">
            <label className="flex min-w-0 flex-col gap-1.5 text-sm">
              <span>{t("email")}</span>
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                dir="ltr"
                className="min-w-0 rounded-xl border border-border bg-transparent px-3.5 py-2.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={resending}
              className="w-fit max-w-full rounded-sm bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {t("resendConfirmationButton")}
            </button>
            {resendAcknowledged && <p role="status" className="text-sm">{t("resendConfirmationAcknowledgment")}</p>}
          </form>
        )}

        <div className="flex items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-border" />
          {t("or")}
          <span className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={handleSubmit} className="form-roles flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm">
            {t("email")}
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              className="rounded-xl border border-border bg-transparent px-3.5 py-2.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
            />
          </label>

          <PasswordField
            label={t("password")}
            labelAction={
              <Link
                href="/forgot-password"
                className="text-xs text-primary underline"
              >
                {t("forgotPassword")}
              </Link>
            }
            name="password"
            autoComplete="current-password"
          />

          <button
            type="submit"
            disabled={loading}
            className="mt-1 rounded-sm bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {t("loginButton")}
          </button>
        </form>
      </AuthCard>
    </>
  );
}
