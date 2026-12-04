"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import ErrorNote from "@/components/ErrorNote";

/**
 * The way back. The page has already turned the email off by the time
 * anybody sees it, so this is here for the two people who clicked the
 * link by accident — and for the one whose mail client offered its own
 * unsubscribe button and took it as read.
 *
 * Posts the same token the page was opened with: no sign-in, and no way
 * to switch anything on for anybody else.
 */
export default function ResubscribeButton({ token }: { token: string }) {
  const t = useTranslations("Unsubscribe");
  // Borrowed rather than translated again: the same sentence already
  // exists in four languages for the settings card on the profile page.
  const tSave = useTranslations("Notifications");
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");
  const [error, setError] = useState(false);

  async function turnBackOn() {
    setState("saving");
    setError(false);

    try {
      const res = await fetch("/api/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, on: true }),
      });

      if (!res.ok) throw new Error("failed");
      setState("done");
    } catch {
      setState("idle");
      setError(true);
    }
  }

  if (state === "done") {
    return <p className="text-sm font-medium text-accent">{t("resubscribed")}</p>;
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={turnBackOn}
        disabled={state === "saving"}
        className="rounded-sm border border-border px-3.5 py-1.5 text-sm font-medium hover:bg-foreground/5 disabled:opacity-50"
      >
        {t("resubscribeAction")}
      </button>
      {error && <ErrorNote>{tSave("saveError")}</ErrorNote>}
    </div>
  );
}
