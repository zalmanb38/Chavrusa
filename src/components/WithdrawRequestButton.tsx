"use client";

import { useState } from "react";
import { refreshSessionCounts } from "@/lib/session-refresh";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import ErrorNote from "@/components/ErrorNote";

/** Withdraw the member's own pending request, after one confirmation. */
export default function WithdrawRequestButton({ requestId }: { requestId: string }) {
  const t = useTranslations("Requests");
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function withdraw() {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/requests/withdraw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId }),
    }).catch(() => null);
    setLoading(false);
    if (res?.ok) {
      router.refresh();
      refreshSessionCounts();
      return;
    }
    // 409: already answered. Refresh shows its true state.
    if (res?.status === 409) {
      setError(t("withdrawAnswered"));
      router.refresh();
      refreshSessionCounts();
      return;
    }
    setError(t("withdrawFailed"));
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="text-xs text-muted underline"
      >
        {t("withdraw")}
      </button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2" role="group" aria-label={t("withdrawConfirm")}>
      <span className="text-xs">{t("withdrawConfirm")}</span>
      <button
        type="button"
        onClick={withdraw}
        disabled={loading}
        className="text-xs font-semibold underline disabled:opacity-50"
      >
        {t("withdrawYes")}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        disabled={loading}
        className="text-xs text-muted underline disabled:opacity-50"
      >
        {t("withdrawKeep")}
      </button>
      {error && <ErrorNote size="xs">{error}</ErrorNote>}
    </span>
  );
}
