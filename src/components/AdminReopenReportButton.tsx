"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import ErrorNote from "@/components/ErrorNote";

// Reopens a dismissed report. The database enforces everything that matters:
// admin only, dismissed reports only, a written reason of 10 to 500
// characters, the 90-day window, and an audit row (migration 0056). This
// component only collects the reason.
export default function AdminReopenReportButton({
  reportId,
}: {
  reportId: string;
}) {
  const t = useTranslations("Admin");
  const tc = useTranslations("Common");
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleReopen(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setFailed(false);

    const supabase = createClient();
    const { error } = await supabase.rpc("admin_reopen_report", {
      p_report_id: reportId,
      p_reason: reason.trim(),
    });

    setLoading(false);
    if (error) {
      setFailed(true);
      return;
    }
    router.refresh();
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs text-muted underline"
      >
        {t("reopenReport")}
      </button>
    );
  }

  return (
    <form onSubmit={handleReopen} className="flex w-full max-w-md flex-col items-start gap-1.5">
      <textarea
        required
        minLength={10}
        maxLength={500}
        rows={2}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={t("reopenReasonPlaceholder")}
        aria-label={t("reopenReasonPlaceholder")}
        className="w-full rounded-lg border border-border bg-transparent px-2.5 py-1.5 text-xs focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
      />
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={loading || reason.trim().length < 10}
          className="text-xs text-primary underline disabled:opacity-50"
        >
          {t("reopenReport")}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setReason("");
            setFailed(false);
          }}
          className="text-xs text-muted underline"
        >
          {tc("cancel")}
        </button>
      </div>
      {failed && (
        <ErrorNote size="xs">
          <span role="alert">{t("reopenFailed")}</span>
        </ErrorNote>
      )}
    </form>
  );
}
