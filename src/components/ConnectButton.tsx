"use client";

import { useState } from "react";
import { refreshSessionCounts } from "@/lib/session-refresh";
import { useFormatter, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { notify } from "@/lib/notify";
import {
  decideFromLookup,
  isDuplicateRowError,
  type ConnectRequestRow,
  type LookupOutcome,
  type ConnectStatus,
} from "@/lib/connect";
import type { TopicKey } from "@/lib/profile-options";
import {
  hasOfferedSubjects,
  isInvalidSubjectsError,
  offeredSubjects,
} from "@/lib/connect-subjects";
import { useBrowserTimeZone } from "@/lib/browser-time-zone";
import ConnectDialog from "@/components/ConnectDialog";
import ErrorNote from "@/components/ErrorNote";

export default function ConnectButton({
  currentUserId,
  recipientId,
  initialStatus,
  requestId,
  retryAfter,
  onStatusChange,
  recipientName,
  recipientTopics,
  viewerTopics,
  preselectTopic = null,
}: {
  currentUserId: string;
  recipientId: string;
  initialStatus: ConnectStatus;
  requestId: string | null;
  retryAfter: string | null;
  /**
   * Told when this button changes what it says, for the cards that show
   * the same person twice — once in the row, once in the fuller view —
   * and must not end up offering to connect to somebody already asked.
   */
  onStatusChange?: (status: ConnectStatus) => void;
  /** For the dialog's wording; the card's own display name. */
  recipientName: string;
  /** Both profiles' subjects: which are shared, and which are offered. */
  recipientTopics: readonly string[] | null;
  viewerTopics: readonly string[];
  /** Ticked when the dialog opens: the subject of a Suggested section. */
  preselectTopic?: TopicKey | null;
}) {
  const t = useTranslations("Browse");
  const format = useFormatter();
  // The server's zone is what next-intl hands client components; the date
  // a member can ask again must be in their own.
  const timeZone = useBrowserTimeZone();
  const router = useRouter();

  const [status, setStatus] = useState(initialStatus);
  const [currentRequestId, setCurrentRequestId] = useState(requestId);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [stale, setStale] = useState(false);
  // Held in state so that, when the recipient's subjects turn out to have
  // changed, the dialog can be offered the list as the server now has it.
  const [offered, setOffered] = useState(() =>
    offeredSubjects(recipientTopics, viewerTopics),
  );

  function handleConnect() {
    setError(null);
    setStale(false);
    // Nothing to choose from: the plain request, as it always was.
    if (!hasOfferedSubjects(offered)) {
      void send([]);
      return;
    }
    setDialogOpen(true);
  }

  type Live = Extract<LookupOutcome, { kind: "live" }>["live"];

  function adopt(live: Live) {
    setSending(false);
    setDialogOpen(false);
    setStatus(live.status);
    setCurrentRequestId(live.requestId);
    onStatusChange?.(live.status);
    router.refresh();
    refreshSessionCounts();
  }

  async function lookUpLiveRequest(
    supabase: ReturnType<typeof createClient>,
  ): Promise<LookupOutcome> {
    const { data, error: lookupError } = await supabase
      .from("connect_requests")
      .select("id, requester_id, recipient_id, status, updated_at")
      .or(
        `and(requester_id.eq.${currentUserId},recipient_id.eq.${recipientId}),` +
          `and(requester_id.eq.${recipientId},recipient_id.eq.${currentUserId})`,
      );
    return decideFromLookup(
      { data: data as ConnectRequestRow[] | null, error: lookupError },
      currentUserId,
      recipientId,
    );
  }

  async function send(topics: TopicKey[]) {
    setSending(true);
    setError(null);
    setStale(false);

    const supabase = createClient();

    // This page may be out of date: the other person may have asked first,
    // or accepted, since it loaded. If so, show what is true now instead
    // of creating a second request between the same two people.
    const existing = await lookUpLiveRequest(supabase);
    if (existing.kind === "failed") {
      // Could not find out. Never read that as "nothing there" and send.
      setError(existing.message);
      setSending(false);
      return;
    }
    if (existing.kind === "live") {
      adopt(existing.live);
      return;
    }

    const { data: inserted, error: insertError } = await supabase
      .from("connect_requests")
      .insert({
        requester_id: currentUserId,
        recipient_id: recipientId,
        topics,
      })
      .select("id")
      .single();

    if (insertError) {
      if (isDuplicateRowError(insertError)) {
        // Something between these two already exists (another tab, or the
        // other person got there first). Say what it actually is, not what
        // this button assumed: it may be theirs, or already accepted.
        const found = await lookUpLiveRequest(supabase);
        if (found.kind === "live") {
          adopt(found.live);
          return;
        }
        setError(found.kind === "failed" ? found.message : insertError.message);
        setSending(false);
        return;
      }
      if (isInvalidSubjectsError(insertError) && topics.length > 0) {
        // The subjects were refused: most often the recipient changed
        // their profile while the dialog was open. Look again at what
        // they list now and let the member choose again.
        const { data: fresh } = await supabase
          .from("profiles")
          .select("topics")
          .eq("id", recipientId)
          .maybeSingle();
        if (fresh) {
          setOffered(
            offeredSubjects((fresh.topics as string[] | null) ?? [], viewerTopics),
          );
        }
        setStale(true);
      } else {
        setError(insertError.message);
      }
      setSending(false);
      return;
    }

    setSending(false);
    setDialogOpen(false);

    if (inserted?.id) notify("connect_request", inserted.id);

    setStatus("pending_sent");
    onStatusChange?.("pending_sent");
    router.refresh();
    refreshSessionCounts();
  }

  if (status === "matched") {
    return currentRequestId ? (
      <Link
        href={`/matches/${currentRequestId}`}
        className="mt-1 w-fit rounded-sm bg-accent/15 px-3.5 py-1.5 text-sm font-medium text-accent hover:bg-accent/25"
      >
        {t("matched")}
      </Link>
    ) : (
      <span className="mt-1 w-fit rounded-sm bg-accent/15 px-3.5 py-1.5 text-sm font-medium text-accent">
        {t("matched")}
      </span>
    );
  }

  if (status === "pending_sent") {
    return (
      <span className="mt-1 w-fit rounded-sm border border-border px-3.5 py-1.5 text-sm text-muted">
        {t("requestSent")}
      </span>
    );
  }

  if (status === "pending_received") {
    return (
      <Link
        href="/requests"
        className="mt-1 w-fit rounded-sm border border-border px-3.5 py-1.5 text-sm font-medium hover:bg-foreground/5"
      >
        {t("respond")}
      </Link>
    );
  }

  // Declined, and the cooldown hasn't run out. Says when it does, rather
  // than leaving a gap where the button used to be.
  if (status === "declined") {
    return retryAfter ? (
      <span className="mt-1 w-fit px-0.5 py-1.5 text-sm text-muted">
        {t("tryAgainAfter", {
          date: format.dateTime(new Date(retryAfter), { dateStyle: "medium", timeZone }),
        })}
      </span>
    ) : null;
  }

  return (
    <div className="flex flex-col gap-1">
      {dialogOpen && (
        <ConnectDialog
          recipientName={recipientName}
          offered={offered}
          preselect={preselectTopic}
          sending={sending}
          error={error}
          stale={stale}
          onSend={(topics) => void send(topics)}
          onCancel={() => setDialogOpen(false)}
        />
      )}
      <button
        type="button"
        onClick={handleConnect}
        disabled={sending}
        className="mt-1 w-fit rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-slate-600 disabled:opacity-50"
      >
        {t("connect")}
      </button>
      {error && !dialogOpen && <ErrorNote size="xs">{error}</ErrorNote>}
    </div>
  );
}
