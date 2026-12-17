"use client";

import { useState } from "react";
import { useTranslations, useFormatter } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { notify } from "@/lib/notify";
import type { StudySession } from "@/lib/sessions";
import ErrorNote from "@/components/ErrorNote";
import UserText from "@/components/UserText";
import { useBrowserTimeZone } from "@/lib/browser-time-zone";
import { isSessionPast, parseProposedTime, localInputMin, localInputMax } from "@/lib/schedule-time";

export default function SessionCard({
  session,
  currentUserId,
  otherUserName,
}: {
  session: StudySession;
  currentUserId: string;
  otherUserName: string;
}) {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const router = useRouter();
  const timeZone = useBrowserTimeZone();

  const [showCounter, setShowCounter] = useState(false);
  const [counterTime, setCounterTime] = useState("");
  const [loading, setLoading] = useState<
    "confirm" | "cancel" | "counter" | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  const isMyTurn =
    session.status === "proposed" && session.proposed_by !== currentUserId;
  const isWaiting =
    session.status === "proposed" && session.proposed_by === currentUserId;

  async function updateSession(
    action: "confirm" | "cancel" | "counter",
    patch: Record<string, unknown>,
  ) {
    setLoading(action);
    setError(null);

    const supabase = createClient();
    // Only act on the row as this screen last saw it: still proposed, same
    // version. If the other person confirmed, withdrew or countered in the
    // meantime nothing matches, and a stale tap must not overwrite them
    // (a late "confirm" used to resurrect a withdrawn session). Confirming
    // or countering is also only for the person who did NOT propose it.
    let query = supabase
      .from("study_sessions")
      .update(patch)
      .eq("id", session.id)
      .eq("status", "proposed")
      .eq("updated_at", session.updated_at);
    if (action !== "cancel") query = query.neq("proposed_by", currentUserId);
    const { data: changed, error: updateError } = await query.select("id");

    setLoading(null);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    if (!changed || changed.length === 0) {
      // Out of date: show what it is now, send nothing.
      setShowCounter(false);
      router.refresh();
      return;
    }

    // Confirming is what unlocks contact details for both sides, so it's
    // the moment the other person most needs to hear about. Countering is
    // the turn passing back, which is just as invisible without this — it
    // was the one step in the whole exchange that said nothing.
    if (patch.status === "confirmed") notify("session_confirmed", session.id);
    if (action === "counter") notify("session_proposed", session.id);

    router.refresh();
  }

  async function handleCounterSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseProposedTime(counterTime, new Date());
    if (!parsed.ok) return;
    await updateSession("counter", {
      scheduled_at: parsed.iso,
      proposed_by: currentUserId,
      status: "proposed",
    });
    setShowCounter(false);
    setCounterTime("");
  }

  const statusLabel =
    session.status === "confirmed"
      ? t("statusConfirmed")
      : session.status === "cancelled"
        ? t("statusCancelled")
        : isMyTurn
          ? t("statusYourTurn")
          : t("statusWaiting", { name: otherUserName });

  // "Done" is the one thing on this page with a colour of its own; a
  // proposal waiting on you is brass, which is what the rest of the site
  // uses for "this one is yours to act on".
  const statusClass =
    session.status === "confirmed"
      ? "text-sage-deep"
      : session.status === "cancelled"
        ? "text-muted/70"
        : isMyTurn
          ? "text-brass-deep"
          : "text-muted";

  return (
    /*
      A row on a hairline, not a card on a tinted panel. Three of these
      filled a screen each; the same three now read as a list of dates,
      which is what they are.
    */
    <li
      className={`flex flex-col gap-1.5 border-t border-border py-3.5 ${
        session.status === "cancelled" ? "opacity-60" : ""
      }`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span
          className={`text-[15px] font-medium ${
            session.status === "cancelled" ? "line-through" : ""
          }`}
        >
          {format.dateTime(new Date(session.scheduled_at), {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone,
          })}
        </span>
        <span className={`text-[13.5px] ${statusClass}`}>{statusLabel}</span>
      </div>

      {session.note && (
        <p className="text-[13.5px] text-muted">
          <UserText>{session.note}</UserText>
        </p>
      )}

      {error && <ErrorNote size="xs">{error}</ErrorNote>}

      {isMyTurn && !showCounter && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => updateSession("confirm", { status: "confirmed" })}
            disabled={loading !== null || isSessionPast(session.scheduled_at, new Date())}
            className="rounded-sm bg-primary px-3 py-1 text-[13.5px] font-semibold text-primary-foreground disabled:opacity-50"
          >
            {t("confirm")}
          </button>
          <button
            type="button"
            onClick={() => setShowCounter(true)}
            disabled={loading !== null}
            className="rounded-sm border border-border px-3 py-1 text-[13.5px] font-medium hover:bg-foreground/5 disabled:opacity-50"
          >
            {t("suggestDifferentTime")}
          </button>
          <button
            type="button"
            onClick={() => updateSession("cancel", { status: "cancelled" })}
            disabled={loading !== null}
            className="rounded-sm px-2 py-1 text-[13.5px] text-muted underline-offset-4 hover:underline disabled:opacity-50"
          >
            {t("cancel")}
          </button>
        </div>
      )}

      {isMyTurn && showCounter && (
        <form
          onSubmit={handleCounterSubmit}
          className="flex flex-wrap items-end gap-2 pt-1"
        >
          <label className="flex flex-col gap-1 text-[13.5px]">
            {t("dateTimeLabel")}
            <input
              type="datetime-local"
              required
              min={localInputMin(new Date())}
              max={localInputMax(new Date())}
              value={counterTime}
              onChange={(e) => setCounterTime(e.target.value)}
              className="rounded-sm border border-border bg-transparent px-3 py-1.5 text-[13.5px] focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={loading !== null}
            className="rounded-sm bg-primary px-3 py-1 text-[13.5px] font-semibold text-primary-foreground disabled:opacity-50"
          >
            {t("proposeSubmit")}
          </button>
          <button
            type="button"
            onClick={() => setShowCounter(false)}
            className="rounded-sm px-2 py-1 text-[13.5px] text-muted"
          >
            {t("cancel")}
          </button>
        </form>
      )}

      {isWaiting && (
        <button
          type="button"
          onClick={() => updateSession("cancel", { status: "cancelled" })}
          disabled={loading !== null}
          className="w-fit rounded-sm py-1 text-[13.5px] text-muted underline-offset-4 hover:underline disabled:opacity-50"
        >
          {t("withdraw")}
        </button>
      )}
    </li>
  );
}
