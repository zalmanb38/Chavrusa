"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import ErrorNote from "@/components/ErrorNote";

export interface OrphanRow {
  id: string;
  email: string;
  createdAt: string;
}

/** Lists sign-ins that have no profile, each with the same two-step delete the Users page uses. */
export default function AdminOrphanLogins({ rows, locale }: { rows: OrphanRow[]; locale: string }) {
  const t = useTranslations("Admin");
  const router = useRouter();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function remove(userId: string) {
    setBusy(true);
    setError(false);
    const response = await fetch("/api/admin/user", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, action: "delete" }),
    }).catch(() => null);
    setBusy(false);
    if (!response?.ok) {
      setError(true);
      return;
    }
    setConfirming(null);
    router.refresh();
  }

  return (
    <ul className="flex flex-col border-t border-border text-[14px]">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-col gap-2 border-b border-border py-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-muted" dir="ltr">{r.email || "—"}</span>
            <time className="ms-auto text-[13px] text-muted tabular-nums" dateTime={r.createdAt}>
              {new Date(r.createdAt).toLocaleDateString(locale)}
            </time>
            {confirming !== r.id && (
              <button type="button" onClick={() => setConfirming(r.id)} className="text-xs text-clay underline">
                {t("deleteAccount")}
              </button>
            )}
          </div>
          {confirming === r.id && (
            <div className="flex flex-col gap-2">
              <ErrorNote size="xs">{t("deleteConfirmQuestion", { email: r.email })}</ErrorNote>
              <div className="flex flex-wrap gap-3">
                <button type="button" disabled={busy} onClick={() => remove(r.id)} className="rounded-sm bg-clay px-3.5 py-1.5 text-sm font-semibold text-ivory disabled:opacity-50">
                  {t("deleteConfirmButton")}
                </button>
                <button type="button" onClick={() => setConfirming(null)} className="rounded-sm px-3.5 py-1.5 text-sm text-muted">
                  {t("cancelButton")}
                </button>
              </div>
              {error && <ErrorNote size="xs">{t("deleteFailed")}</ErrorNote>}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
