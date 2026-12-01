"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import ErrorNote from "@/components/ErrorNote";
import MenOnlyNotice from "@/components/MenOnlyNotice";
import PasswordField from "@/components/PasswordField";
import PageMasthead, { MASTHEAD_PHOTOS } from "@/components/PageMasthead";

export default function SignupPage() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  // The browse wall sends people here with where they were going; without
  // this they'd sign in and land somewhere they never asked for.
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/profile";

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    // Read the fields from the form itself, never from React state. On
    // Android, autofill and password managers can set a field's value
    // without firing the event React listens for: state stays empty while
    // the box on screen is full, and the check below then rejects a
    // password nobody mistyped.
    const fields = new FormData(e.currentTarget);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");
    const confirmPassword = String(fields.get("confirmPassword") ?? "");

    if (password !== confirmPassword) {
      setError(t("passwordMismatch"));
      return;
    }

    // Mirrors the Auth policy (a letter and a digit), checked here so the
    // rejection arrives while someone is still looking at the field rather
    // than after a round-trip. The letter test is Unicode-aware: on a site
    // read in Hebrew and French, a letter is not only a-z.
    if (!/\p{L}/u.test(password) || !/[0-9]/.test(password)) {
      setError(t("passwordNeedsLetterAndDigit"));
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        // The only place a language preference gets recorded. It rides
        // along on the user from here on, which is what lets the send-email
        // hook write a password reset or an email change in the language
        // someone signed up in — neither of those flows has a locale of
        // its own to read.
        data: { locale },
      },
    });
    setLoading(false);

    if (signUpError) {
      // A sign-up that went through leaves Supabase refusing a second
      // confirmation mail to the same address for a minute, and it says so
      // in raw English ("you can only request this after 57 seconds") on
      // every locale. Pressing the button again is the natural thing to do
      // when the mail hasn't landed yet, so answer it in the reader's own
      // language, and say what actually happened: the mail is on its way.
      const rateLimited =
        signUpError.code === "over_email_send_rate_limit" ||
        signUpError.status === 429;

      setError(
        rateLimited
          ? t("signupEmailAlreadySent")
          : signUpError.message || t("genericError"),
      );
      return;
    }

    if (data.session) {
      router.push(next);
      router.refresh();
    } else {
      setInfo(t("checkEmail"));
    }
  }

  return (
    <>
      <PageMasthead src={MASTHEAD_PHOTOS.auth} width="form" priority>
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">{t("signupTitle")}</h1>
      </PageMasthead>

    <div className="mx-auto flex w-full max-w-[420px] flex-col gap-5 px-6 pt-8 pb-12 sm:pt-10 sm:pb-16">

      <MenOnlyNotice />


      {/* Once the confirmation mail is out there is nothing left to do on
          this form, and leaving it up invites a second press — which
          Supabase answers with a rate-limit refusal rather than a second
          mail. Show the note in its place. */}
      {info ? (
        <p className="text-sm text-accent">{info}</p>
      ) : (
        <div className="flex flex-col gap-6">
          <GoogleSignInButton next={next} />

          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-border" />
            {t("orUseEmail")}
            <span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
              name="password"
              hint={t("passwordHint")}
              autoComplete="new-password"
              minLength={8}
            />

            <PasswordField
              label={t("confirmPassword")}
              name="confirmPassword"
              autoComplete="new-password"
              minLength={8}
            />

            {error && <ErrorNote>{error}</ErrorNote>}

            <button
              type="submit"
              disabled={loading}
              className="rounded-sm bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {t("signupButton")}
            </button>
          </form>
        </div>
      )}

      <p className="text-center text-sm text-muted">
        {t("haveAccount")}{" "}
        <Link href="/login" className="font-medium text-primary underline">
          {t("loginLink")}
        </Link>
      </p>
    </div>
    </>
  );
}
