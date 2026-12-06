"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { authCallbackUrl, authLocale, authReturnPath, localizedAuthPath } from "@/lib/auth-return";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import ErrorNote from "@/components/ErrorNote";
import MenOnlyNotice from "@/components/MenOnlyNotice";
import PasswordField from "@/components/PasswordField";
import AgeConsentCheckbox from "@/components/AgeConsentCheckbox";

export default function SignupPage() {
  const t = useTranslations("Auth");
  const ageGate = useTranslations("AgeGate");
  const locale = useLocale();
  const router = useRouter();
  // The browse wall sends people here with where they were going; without
  // this they'd sign in and land somewhere they never asked for.
  const searchParams = useSearchParams();
  const next = authReturnPath(searchParams.get("next"));
  // The home page's closing band is a plain GET form that hands the
  // address it collected to this page. Without reading it back the
  // visitor types the same address twice and the box they filled in
  // looks like it did nothing.
  const prefilledEmail = searchParams.get("email") ?? "";

  const [error, setError] = useState<string | null>(null);
  const [googleFailed, setGoogleFailed] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  // Kept so the confirmation screen can name the address the mail went to.
  // "Check your email" is only actionable if you know which inbox, and a
  // typo in the address is the commonest reason the mail never lands.
  const [sentTo, setSentTo] = useState("");
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    setError(null);
    setGoogleFailed(false);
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
    const ageConfirmed = fields.get("ageConfirmed") === "on";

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

    // The 18+ confirmation (approved 4 Dec 2026). Ticking the box here is
    // what records it: the flag rides on the sign-up metadata, and a
    // database trigger (migration 0049) writes the dated record as the
    // account is created, so an email sign-up never sees the one-time screen.
    if (!ageConfirmed) {
      setError(ageGate("required"));
      return;
    }

    submitting.current = true;
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: authCallbackUrl(window.location.origin, next, locale, "confirmation"),
          // The only place a language preference gets recorded. It rides
          // along on the user from here on, which is what lets the send-email
          // hook write a password reset or an email change in the language
          // someone signed up in — neither of those flows has a locale of
          // its own to read.
          data: { locale, age_confirmed: true },
        },
      });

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
        router.push(localizedAuthPath(next, authLocale(locale)));
        router.refresh();
      } else {
        setSentTo(email);
        setInfo(t("checkEmail"));
      }
    } catch {
      setError(t("genericError"));
    } finally {
      setLoading(false);
      submitting.current = false;
    }
  }

  // Once the confirmation mail is out there is nothing left to do on this
  // form, and leaving it up invites a second press — which Supabase answers
  // with a rate-limit refusal rather than a second mail. The form is
  // replaced by a screen of its own: a mail mark, the instruction at
  // reading size rather than as a footnote, and the address it went to,
  // which is the one fact that makes "check your email" actionable and the
  // one thing a typo breaks. The sign-up title and the men-only notice go
  // with the form — neither has anything to say to somebody who has
  // already signed up.
  if (info) {
    return (
      <div
        data-signup-sent
        className="flex w-full flex-col items-center gap-5 py-6 text-center sm:py-10"
      >
        <MailMark />

        <p className="text-balance text-[17px] leading-snug">{info}</p>

        {sentTo && (
          <p className="border-s-2 border-brass ps-3 text-start text-sm font-medium break-all">
            {sentTo}
          </p>
        )}

        <Link
          href={`/login?next=${encodeURIComponent(next)}`}
          className="mt-1 text-sm font-medium text-primary underline"
        >
          {t("backToLogin")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-5">

      {/* An aside, not a second headline. It has to be read before anyone
          invests effort, so it stays above the form — but at 13px and in
          muted ink it reads as the note it is, instead of competing with
          the title for the loudest thing on the page. */}
      <MenOnlyNotice className="text-[13px] leading-snug text-muted lg:hidden" />

      <div className="flex flex-col gap-5">
        <GoogleSignInButton
          next={next}
          onError={() => {
            setError(null);
            setGoogleFailed(true);
          }}
        />
        {googleFailed && <ErrorNote>{t("googleRecoveryError")}</ErrorNote>}

        <div className="flex items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-border" />
          {t("orUseEmail")}
          <span className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <label className="flex flex-col gap-1.5 text-sm">
            {t("email")}
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              defaultValue={prefilledEmail}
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

          <AgeConsentCheckbox />

          {error && <ErrorNote>{error}</ErrorNote>}

          <button
            type="submit"
            disabled={loading}
            className="mt-1 rounded-sm bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {t("signupButton")}
          </button>

          {/* The question a cautious visitor is actually asking at this
              point, answered where they are asking it. It is also the
              strongest thing the site can say for itself: contact
              details are gated on a confirmed session in the database,
              and a profile never carries them at all. */}
          <p className="text-[13px] leading-snug text-muted">
            {t("contactPrivacyNote")}
          </p>
        </form>
      </div>

      <p className="text-center text-sm text-muted">
        {t("haveAccount")}{" "}
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-medium text-primary underline">
          {t("loginLink")}
        </Link>
      </p>
    </div>
  );
}

/**
 * An open envelope, drawn to the same rules as the book in the wordmark:
 * line art, 1.8 stroke, currentColor, no fill. It marks the confirmation
 * screen as a place you have arrived at rather than a message left behind
 * on the form.
 */
function MailMark() {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="size-8 text-brass"
      aria-hidden="true"
    >
      <rect
        x="3.5"
        y="7.5"
        width="25"
        height="17"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M3.5 8.5 16 17.5 28.5 8.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
