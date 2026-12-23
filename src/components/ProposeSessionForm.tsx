"use client";

import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { proposeSession, type SessionsClient } from "@/lib/session-actions";
import { notify } from "@/lib/notify";
import ErrorNote from "@/components/ErrorNote";
import SafetyReminder from "@/components/SafetyReminder";
import { useBrowserTimeZone } from "@/lib/browser-time-zone";
import { localInputMax, localInputMin, parseProposedTime } from "@/lib/schedule-time";

/**
 * Suggesting a time.
 *
 * A permanently-open boxed form at the foot of the page meant two empty
 * fields sat under every conversation whether or not anybody was about to
 * fill them. It opens from a line of its own instead — and starts open
 * when there is no session yet, which is the one case where filling it in
 * is the next thing to do.
 */
export default function ProposeSessionForm({
  connectRequestId,
  currentUserId,
  defaultOpen = false,
  inPersonPossible = false,
}: {
  connectRequestId: string;
  currentUserId: string;
  defaultOpen?: boolean;
  /** Both people's learning preference allows meeting in person. */
  inPersonPossible?: boolean;
}) {
  const t = useTranslations("Schedule");
  const tAuth = useTranslations("Auth");
  const router = useRouter();

  // This form can be open in the server's HTML. The limits are wall-clock times,
  // so they wait for the browser: the server's would be in UTC, and React keeps
  // a server-rendered attribute even when the browser's differs.
  const inBrowser = useBrowserTimeZone() !== undefined;

  const [open, setOpen] = useState(defaultOpen);
  const [scheduledAt, setScheduledAt] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // State updates are async, so a fast double tap or Enter could submit twice.
  const submitting = useRef(false);
  const [refreshing, startTransition] = useTransition();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    const parsed = parseProposedTime(scheduledAt, new Date());
    if (!parsed.ok) return;

    submitting.current = true;
    setSaving(true);
    setError(null);

    // The id comes back because the notification needs it. If the answer is
    // lost in flight the helper looks the row up instead of letting a retry
    // create a second identical proposal.
    const result = await proposeSession(createClient() as unknown as SessionsClient, {
      connectRequestId,
      currentUserId,
      iso: parsed.iso,
      note,
    });

    if (result.outcome === "error") {
      submitting.current = false;
      setSaving(false);
      // Nothing saved: keep the typed time and note.
      setError(tAuth("genericError"));
      return;
    }

    if (result.id) notify("session_proposed", result.id);

    setScheduledAt("");
    setNote("");
    // Stay "saving" until the refreshed page is in place, so the button cannot be pressed again while the list is catching up.
    startTransition(() => router.refresh());
    submitting.current = false;
    setSaving(false);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-fit border-t border-transparent py-2 text-[13.5px] font-medium text-accent underline underline-offset-4 hover:text-brass-deep"
      >
        {t("proposeTitle")}
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 border-t border-border pt-4"
    >
      {inPersonPossible && <SafetyReminder kind="meeting" />}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[13.5px]">
          {t("dateTimeLabel")}
          <input
            type="datetime-local"
            required
            min={inBrowser ? localInputMin(new Date()) : undefined}
            max={inBrowser ? localInputMax(new Date()) : undefined}
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
            className="min-h-11 rounded-sm border border-border bg-transparent px-3.5 py-2.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
          />
        </label>

        <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-[13.5px]">
          {t("noteLabel")}
          <input
            type="text"
            value={note}
            placeholder={t("notePlaceholder")}
            onChange={(e) => setNote(e.target.value)}
            className="min-h-11 rounded-sm border border-border bg-transparent px-3.5 py-2.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
          />
        </label>
      </div>

      {error && <ErrorNote size="xs">{error}</ErrorNote>}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving || refreshing}
          className="min-h-11 w-fit rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {t("proposeSubmit")}
        </button>
        {!defaultOpen && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="min-h-11 rounded-sm px-2 text-sm text-muted underline-offset-4 hover:underline"
          >
            {t("cancel")}
          </button>
        )}
      </div>
    </form>
  );
}
