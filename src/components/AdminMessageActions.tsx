"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import ErrorNote from "@/components/ErrorNote";

export default function AdminMessageActions({
  messageId,
  handled,
  spam,
  email,
}: {
  messageId: string;
  handled: boolean;
  spam: boolean;
  email: string;
}) {
  const t = useTranslations("Admin");
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [body, setBody] = useState("");

  async function setFlags(changes: { handled?: boolean; spam?: boolean }) {
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const { error: updateError } = await supabase
      .from("contact_messages")
      .update(changes)
      .eq("id", messageId);

    setLoading(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    router.refresh();
  }

  async function sendReply() {
    if (!body.trim()) {
      setError(t("replyEmpty"));
      return;
    }

    setLoading(true);
    setError(null);

    const res = await fetch("/api/admin/messages/reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId, body }),
    });

    setLoading(false);

    if (!res.ok) {
      setError(t("replyEmailFailed"));
      return;
    }

    // Stored but undelivered is its own outcome: the reply is on the card
    // either way, so the only thing left to say is that it needs sending
    // again.
    const result = await res.json().catch(() => null);
    if (result && result.emailSent === false) {
      setError(t("replyEmailFailed"));
    }

    setBody("");
    setComposing(false);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      {composing && (
        <div className="flex flex-col gap-2">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            maxLength={5000}
            placeholder={t("replyPlaceholder")}
            className="w-full rounded-lg border border-border bg-surface p-3 text-sm"
          />
          <p className="text-xs text-muted">{t("replyNote", { email })}</p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={sendReply}
              disabled={loading}
              className="w-fit rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {loading ? t("replySending") : t("replySend")}
            </button>
            <button
              type="button"
              onClick={() => {
                setComposing(false);
                setError(null);
              }}
              disabled={loading}
              className="text-xs text-muted underline disabled:opacity-50"
            >
              {t("replyCancel")}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {!composing && !spam && (
          <button
            type="button"
            onClick={() => setComposing(true)}
            className="text-xs text-muted underline"
          >
            {t("replyButton")}
          </button>
        )}
        <button
          type="button"
          onClick={() => setFlags({ spam: !spam })}
          disabled={loading}
          className="text-xs text-muted underline disabled:opacity-50"
        >
          {spam ? t("notSpam") : t("markSpam")}
        </button>
        <button
          type="button"
          onClick={() => setFlags({ handled: !handled })}
          disabled={loading}
          className="text-xs text-muted underline disabled:opacity-50"
        >
          {handled ? t("markUnhandled") : t("markHandled")}
        </button>
      </div>

      {error && (
        <div className="flex justify-end">
          <ErrorNote size="xs">{error}</ErrorNote>
        </div>
      )}
    </div>
  );
}
