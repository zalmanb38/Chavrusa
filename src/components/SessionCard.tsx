"use client";

import { useRef, useState, useTransition } from "react";
import { useTranslations, useFormatter } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { proposeSession, updateSession, type SessionsClient } from "@/lib/session-actions";
import { notify } from "@/lib/notify";
import type { SessionMove, StudySession } from "@/lib/sessions";
import ErrorNote from "@/components/ErrorNote";
import UserText from "@/components/UserText";
import SessionShareCalendar from "@/components/SessionShareCalendar";
import { useBrowserTimeZone } from "@/lib/browser-time-zone";
import { isSessionPast, parseProposedTime, localInputMin, localInputMax } from "@/lib/schedule-time";

export default function SessionCard({
  session,
  move = { from: null, canMove: false },
  currentUserId,
  otherUserName,
}: {
  session: StudySession;
  move?: SessionMove;
  currentUserId: string;
  otherUserName: string;
}) {
  const t = useTranslations("Schedule");
  const tAuth = useTranslations("Auth");
  const format = useFormatter();
  const router = useRouter();
  const timeZone = useBrowserTimeZone();

  const [showCounter, setShowCounter] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [counterTime, setCounterTime] = useState("");
  const [loading, setLoading] = useState<
    "confirm" | "cancel" | "counter" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startTransition] = useTransition();

  const isMyTurn =
    session.status === "proposed" && session.proposed_by !== currentUserId;
  const isWaiting =
    session.status === "proposed" && session.proposed_by === currentUserId;
  // A confirmed session is never rewritten. Suggesting another time for it adds
  // a proposal beside it, and only the other person confirming moves it.
  const isUpcoming = session.status === "confirmed" && !isSessionPast(session.scheduled_at, new Date());
  const isMovable = move.canMove && isUpcoming;

  // Taps are async, so a second tap before the first returns would repeat
  // the write and, on success, the notification.
  const inFlight = useRef(false);

  async function runUpdate(
    action: "confirm" | "cancel" | "counter",
    patch: Record<string, unknown>,
  ): Promise<boolean> {
    if (inFlight.current) return false;
    inFlight.current = true;
    setLoading(action);
    setError(null);

    const outcome = await updateSession(
      createClient() as unknown as SessionsClient,
      session,
      currentUserId,
      action,
      patch,
    );

    inFlight.current = false;
    setLoading(null);

    if (outcome === "error") {
      // Definitely not saved: leave the editor and what was typed as they
      // are. A failed counterproposal has its own message; the other
      // actions keep the generic one.
      setError(action === "counter" ? t("counterSaveFailed") : tAuth("genericError"));
      return false;
    }

    if (outcome === "unknown") {
      // Could not tell whether it saved, even after re-reading. Do not claim
      // a definitive failure: refresh so the page shows what the database
      // holds, keep the typed time, and say only the generic line. Submitting
      // again is safe, because it reconciles before it writes.
      setError(tAuth("genericError"));
      router.refresh();
      return false;
    }

    if (outcome === "stale") {
      // Out of date: show what the session is now, send nothing, and do not
      // report success. What was typed stays until the refreshed card
      // replaces this editor.
      router.refresh();
      return false;
    }

    // "ok" and "recovered" are both saved. A recovered write never got its
    // answer back, so its notification has not been sent yet; notify is
    // idempotent per row state, so sending it here is safe.
    // Confirming is what unlocks contact details for both sides, so it's
    // the moment the other person most needs to hear about. Countering is
    // the turn passing back. Only a confirmed write notifies, once.
    if (patch.status === "confirmed") notify("session_confirmed", session.id);
    if (action === "counter") notify("session_proposed", session.id);

    startTransition(() => router.refresh());
    return true;
  }

  async function runMove(iso: string): Promise<boolean> {
    if (inFlight.current) return false;
    inFlight.current = true;
    setLoading("counter");
    setError(null);

    const result = await proposeSession(createClient() as unknown as SessionsClient, {
      connectRequestId: session.connect_request_id,
      currentUserId,
      iso,
      note: session.note,
      replacesSessionId: session.id,
    });

    inFlight.current = false;
    setLoading(null);

    if (result.outcome === "error") {
      setError(t("counterSaveFailed"));
      return false;
    }
    if (result.outcome === "stale") {
      // Cancelled meanwhile, or the other person suggested a time first.
      router.refresh();
      return false;
    }
    if (result.id) notify("session_proposed", result.id);
    startTransition(() => router.refresh());
    return true;
  }

  async function handleCounterSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseProposedTime(counterTime, new Date());
    if (!parsed.ok) return;
    const ok = isMovable
      ? await runMove(parsed.iso)
      : await runUpdate("counter", {
          scheduled_at: parsed.iso,
          proposed_by: currentUserId,
          status: "proposed",
        });
    // Close the editor and clear the time only once the save is confirmed.
    if (ok) {
      setShowCounter(false);
      setCounterTime("");
    }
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
          {/* The time being given up, struck through ahead of the new one:
              confirming a move cancels it, so it has to be in view. */}
          {move.from && (
            <>
              <del className="font-normal text-muted">
                {format.dateTime(new Date(move.from), {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone,
                })}
              </del>{" "}
            </>
          )}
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
            onClick={() => runUpdate("confirm", { status: "confirmed" })}
            disabled={loading !== null || refreshing || isSessionPast(session.scheduled_at, new Date())}
            className="min-h-11 rounded-sm bg-primary px-3 text-[13.5px] font-semibold text-primary-foreground disabled:opacity-50"
          >
            {t("confirm")}
          </button>
          <button
            type="button"
            onClick={() => setShowCounter(true)}
            disabled={loading !== null || refreshing}
            className="min-h-11 rounded-sm border border-border px-3 text-[13.5px] font-medium hover:bg-foreground/5 disabled:opacity-50"
          >
            {t("suggestDifferentTime")}
          </button>
          <button
            type="button"
            onClick={() => runUpdate("cancel", { status: "cancelled" })}
            disabled={loading !== null || refreshing}
            className="min-h-11 rounded-sm px-2 text-[13.5px] text-muted underline-offset-4 hover:underline disabled:opacity-50"
          >
            {t("cancel")}
          </button>
        </div>
      )}

      {isUpcoming && !showCounter && !askCancel && (
        <div className="flex flex-wrap items-center gap-x-4">
          {isMovable && (
            <button
              type="button"
              onClick={() => setShowCounter(true)}
              disabled={loading !== null || refreshing}
              className="min-h-11 w-fit rounded-sm text-[13.5px] text-muted underline-offset-4 hover:underline disabled:opacity-50"
            >
              {t("suggestDifferentTime")}
            </button>
          )}
          <button
            type="button"
            onClick={() => setAskCancel(true)}
            disabled={loading !== null || refreshing}
            className="min-h-11 w-fit rounded-sm text-[13.5px] text-muted underline-offset-4 hover:underline disabled:opacity-50"
          >
            {t("cancel")}
          </button>
          <SessionShareCalendar
            fileName="chavrusa-session"
            slots={[{
              uid: `session-${session.id}`,
              startUtc: session.scheduled_at,
              endUtc: new Date(new Date(session.scheduled_at).getTime() + 3600_000).toISOString(),
            }]}
          />
        </div>
      )}

      {/* Cancelling is final and takes effect for both, so it asks once. */}
      {isUpcoming && askCancel && (
        <div role="group" aria-label={t("cancelSessionQuestion")} className="flex flex-wrap items-center gap-2 pt-0.5">
          <span className="text-[13.5px] font-medium">{t("cancelSessionQuestion")}</span>
          <button
            type="button"
            onClick={() => runUpdate("cancel", { status: "cancelled" })}
            disabled={loading !== null || refreshing}
            className="min-h-11 rounded-sm border border-border px-3 text-[13.5px] font-medium hover:bg-foreground/5 disabled:opacity-50"
          >
            {t("cancelSessionYes")}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => setAskCancel(false)}
            disabled={loading !== null || refreshing}
            className="min-h-11 rounded-sm px-2 text-[13.5px] text-muted underline-offset-4 hover:underline disabled:opacity-50"
          >
            {t("cancelSessionKeep")}
          </button>
        </div>
      )}

      {(isMyTurn || isMovable) && showCounter && (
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
              className="min-h-11 rounded-sm border border-border bg-transparent px-3 text-[13.5px] focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={loading !== null || refreshing}
            className="min-h-11 rounded-sm bg-primary px-3 text-[13.5px] font-semibold text-primary-foreground disabled:opacity-50"
          >
            {t("proposeSubmit")}
          </button>
          <button
            type="button"
            onClick={() => setShowCounter(false)}
            className="min-h-11 rounded-sm px-2 text-[13.5px] text-muted"
          >
            {t("cancel")}
          </button>
        </form>
      )}

      {isWaiting && (
        <button
          type="button"
          onClick={() => runUpdate("cancel", { status: "cancelled" })}
          disabled={loading !== null || refreshing}
          className="min-h-11 w-fit rounded-sm text-[13.5px] text-muted underline-offset-4 hover:underline disabled:opacity-50"
        >
          {t("withdraw")}
        </button>
      )}
    </li>
  );
}
