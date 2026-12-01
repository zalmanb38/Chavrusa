"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import ErrorNote from "@/components/ErrorNote";
import PasswordField from "@/components/PasswordField";
import PageMasthead, { MASTHEAD_PHOTOS } from "@/components/PageMasthead";

export default function LoginPage() {
  const t = useTranslations("Auth");
  const router = useRouter();
  // The browse wall sends people here with where they were going; without
  // this they'd sign in and land somewhere they never asked for.
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/profile";

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    // Read from the form, not from React state: autofill can fill a field
    // without React hearing about it, which would send an empty password.
    const fields = new FormData(e.currentTarget);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");

    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    setLoading(false);

    if (signInError) {
      setError(signInError.message || t("genericError"));
      return;
    }

    router.push(next);
    router.refresh();
  }

  return (
    <>
      <PageMasthead src={MASTHEAD_PHOTOS.auth} width="form" priority>
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">{t("loginTitle")}</h1>
      </PageMasthead>

    <div className="mx-auto flex w-full max-w-[420px] flex-col gap-5 px-6 pt-8 pb-12 sm:pt-10 sm:pb-16">

      <div className="flex flex-col gap-6">
        <GoogleSignInButton next={next} />

        <div className="flex items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-border" />
          {t("or")}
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
            autoComplete="current-password"
          />

          <Link
            href="/forgot-password"
            className="-mt-2 self-end text-sm text-primary underline"
          >
            {t("forgotPassword")}
          </Link>

          {error && <ErrorNote>{error}</ErrorNote>}

          <button
            type="submit"
            disabled={loading}
            className="rounded-sm bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {t("loginButton")}
          </button>
        </form>
      </div>

      <p className="text-center text-sm text-muted">
        {t("noAccount")}{" "}
        <Link href="/signup" className="font-medium text-primary underline">
          {t("signupLink")}
        </Link>
      </p>
    </div>
    </>
  );
}
