"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { refreshSessionCounts } from "@/lib/session-refresh";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import ErrorNote from "@/components/ErrorNote";
import {
  MAX_MESSAGE_LENGTH,
  acknowledgedSend,
  draftIdentity,
  findDeliveredSend,
  mergeThreadMessages,
  type Message,
} from "@/lib/messages";
import { useBrowserTimeZone } from "@/lib/browser-time-zone";
import UserText from "@/components/UserText";
import SafetyReminder from "@/components/SafetyReminder";

/**
 * The conversation on a match page.
 *
 * Messages arrive rendered from the server; this adds sending, and marks
 * the thread read on open. There is no polling — a chavrusa conversation
 * is a handful of messages about when to learn, not a live chat, and a
 * refresh loop on every open match page would cost far more than it gives.
 */
export default function MessageThread({
  requestId,
  initialMessages,
  viewerId,
  partnerName,
}: {
  requestId: string;
  initialMessages: Message[];
  viewerId: string;
  partnerName: string;
}) {
  const t = useTranslations("Messages");
  // Rendered through next-intl rather than toLocaleString: the server
  // formatted these in the server's locale and time zone and the browser
  // then reformatted them in the reader's, which is a hydration mismatch
  // on every thread with a message in it.
  const format = useFormatter();
  const timeZone = useBrowserTimeZone();
  const router = useRouter();

  const [sent, setSent] = useState<Message[]>([]);
  const messages = useMemo(
    () => mergeThreadMessages(initialMessages, sent),
    [initialMessages, sent],
  );
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sendInFlight = useRef(false);
  const attempted = useRef(new Set<string>());
  const readWrites = useRef(Promise.resolve());
  // A send whose answer was lost: what was typed, and which messages were
  // already in the thread, so a refreshed thread can tell us if it landed.
  const draft = useRef<{ id: string; body: string } | null>(null);
  const unconfirmed = useRef<{ id: string; body: string } | null>(null);

  useEffect(() => {
    const pending = unconfirmed.current;
    if (!pending) return;
    if (!findDeliveredSend(initialMessages, viewerId, pending.id)) return;
    unconfirmed.current = null;
    if (draft.current?.id === pending.id) draft.current = null;
    // It did arrive. Clear the draft (unless they have since typed
    // something else) so that "try again" does not post it twice.
    setBody((current) => (current.trim() === pending.body ? "" : current));
    setError(null);
  }, [initialMessages, viewerId]);

  useEffect(() => {
    const fresh = initialMessages.filter(
      (m) => m.connect_request_id === requestId && m.sender_id !== viewerId &&
        m.read_at === null && !attempted.current.has(m.id),
    );
    if (!fresh.length) return;
    for (const message of fresh) attempted.current.add(message.id);

    // A read already in flight may have updated the database before these
    // rows arrived. Queue another write for the newly displayed rows.
    readWrites.current = readWrites.current.then(async () => {
      try {
        const response = await fetch("/api/messages/read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId }),
        });
        if (response.ok) {
          router.refresh();
          refreshSessionCounts();
        }
      } catch {
        // Leave the badge for the next visit or newly arrived message.
      }
    });
  }, [initialMessages, requestId, viewerId, router]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = body.trim();
    if (!trimmed || sendInFlight.current) return;
    sendInFlight.current = true;
    // The same text keeps the same identity across retries.
    const identity = draftIdentity(draft.current, trimmed, () => crypto.randomUUID());
    draft.current = identity;

    setSending(true);
    setError(null);

    try {
      const response = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, body: trimmed, id: identity.id }),
      });

      if (!response.ok) {
        // The cap and a lost match need different explanations: one is
        // "wait a moment", the other is "this conversation is over".
        setError(response.status === 429 ? t("rateLimited") : t("sendFailed"));
        return;
      }

      const json = await response.json().catch(() => null);
      // Only the exact logical id coming back proves this draft was stored.
      // A 2xx with a missing, different or unreadable body proves nothing:
      // keep the text and its retry identity, and reload the thread, which
      // is the authority on whether it arrived.
      const ack = acknowledgedSend(json, identity.id);
      if (!ack) {
        setError(t("sendFailed"));
        unconfirmed.current = identity;
        router.refresh();
        refreshSessionCounts();
        return;
      }
      setSent((prev) => [...prev, {
        id: identity.id,
        connect_request_id: requestId,
        sender_id: viewerId,
        body: trimmed,
        created_at: ack.created_at ?? new Date().toISOString(),
        read_at: null,
      }]);
      draft.current = null;
      unconfirmed.current = null;
      setBody("");
      router.refresh();
      refreshSessionCounts();
    } catch {
      setError(t("sendFailed"));
      // The request may have reached the server before the connection
      // dropped. Reload the thread to find out.
      unconfirmed.current = identity;
      router.refresh();
      refreshSessionCounts();
    } finally {
      sendInFlight.current = false;
      setSending(false);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 border-t-2 border-border pt-3">
        <h2 className="text-[17px] font-semibold">{t("title")}</h2>
        <p className="text-[13px] text-muted">{t("hint")}</p>
      </div>

      {messages.length === 0 ? (
        <p className="text-sm text-muted">
          {t("empty", { name: partnerName })}
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {messages.map((message) => {
            const mine = message.sender_id === viewerId;
            return (
              <li
                key={message.id}
                className={`flex flex-col gap-1 ${mine ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[34em] px-3.5 py-2.5 text-[15px] whitespace-pre-wrap ${
                    mine
                      ? "bg-primary text-primary-foreground"
                      : "bg-surface"
                  }`}
                >
                  {/* Somebody's own words, in whichever script they
                      typed: isolated, so an English message in the Hebrew
                      interface keeps its own punctuation at its own end. */}
                  <UserText>{message.body}</UserText>
                </div>
                <span className="text-[13px] text-muted">
                  {format.dateTime(new Date(message.created_at), {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone,
                  })}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {/* Only until the first message: once either person has written, the
          conversation has begun and the reminder has done its job. */}
      {messages.length === 0 && <SafetyReminder kind="conversation" />}

      <form onSubmit={send} className="flex flex-col gap-2">
        <label htmlFor="message-body" className="sr-only">
          {t("composerLabel")}
        </label>
        <textarea
          id="message-body"
          value={body}
          rows={3}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder={t("composerPlaceholder")}
          onChange={(e) => setBody(e.target.value)}
          className="border border-border bg-transparent px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] text-muted">
            {body.length}/{MAX_MESSAGE_LENGTH}
          </span>
          <button
            type="submit"
            disabled={sending || body.trim().length === 0}
            className="min-h-11 bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-45"
          >
            {sending ? t("sending") : t("send")}
          </button>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
      </form>
    </section>
  );
}
