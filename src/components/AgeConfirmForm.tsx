"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import ErrorNote from "@/components/ErrorNote";
import AgeConsentCheckbox from "@/components/AgeConsentCheckbox";

/**
 * The one-time screen's form. Records the confirmation through
 * confirm_age(), which stamps the caller and the server's time, then
 * moves on with a full page load so the proxy sees the new state.
 */
export default function AgeConfirmForm({ next }: { next: string }) {
  const t = useTranslations("AgeGate");
  const auth = useTranslations("Auth");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    setError(null);

    const confirmed = new FormData(e.currentTarget).get("ageConfirmed") === "on";
    if (!confirmed) {
      setError(t("required"));
      return;
    }

    submitting.current = true;
    setLoading(true);
    const { error: rpcError } = await createClient().rpc("confirm_age");
    if (rpcError) {
      submitting.current = false;
      setLoading(false);
      setError(auth("genericError"));
      return;
    }
    window.location.assign(next);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
      <AgeConsentCheckbox />

      {error && <ErrorNote>{error}</ErrorNote>}

      <button
        type="submit"
        disabled={loading}
        className="mt-1 rounded-sm bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {t("continue")}
      </button>

      <p className="text-[13px] leading-snug text-muted">{t("recordNote")}</p>
    </form>
  );
}
