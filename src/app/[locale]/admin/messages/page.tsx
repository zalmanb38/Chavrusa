import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/lib/admin";
import AdminNav from "@/components/AdminNav";
import AdminMessageActions from "@/components/AdminMessageActions";
import { scoreMessage } from "@/lib/spam-signals";

interface ContactMessage {
  id: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  user_id: string | null;
  handled: boolean;
  spam: boolean;
  created_at: string;
}

interface ContactReply {
  id: string;
  message_id: string;
  body: string;
  email_sent: boolean;
  created_at: string;
}

export default async function AdminMessagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const { spam: spamParam } = await searchParams;
  const showSpam = spamParam === "1";

  const t = await getTranslations("Admin");
  const tContact = await getTranslations("Contact");
  const { supabase } = await requireAdmin(locale);

  const { data } = await supabase
    .from("contact_messages")
    .select(
      "id, name, email, topic, message, user_id, handled, spam, created_at",
    )
    // Unhandled first, then newest — the queue should open on what's left
    // to do, not on whatever arrived most recently.
    .order("handled", { ascending: true })
    .order("created_at", { ascending: false });

  const all = (data ?? []) as ContactMessage[];
  const spamCount = all.filter((m) => m.spam).length;
  // Spam is hidden rather than deleted, so a wrongly flagged message is
  // one toggle away from coming back.
  const messages = showSpam ? all : all.filter((m) => !m.spam);
  const openCount = all.filter((m) => !m.handled && !m.spam).length;

  const { data: replyData } = await supabase
    .from("contact_message_replies")
    .select("id, message_id, body, email_sent, created_at")
    .order("created_at", { ascending: true });

  const replies = (replyData ?? []) as ContactReply[];
  const repliesFor = (messageId: string) =>
    replies.filter((r) => r.message_id === messageId);

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-6 py-12 sm:px-10">
      <div className="flex flex-col gap-4">
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">{t("messagesTitle")}</h1>
        <AdminNav />
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-muted">
          {t("messagesOpenCount", { count: openCount })}
        </p>
        {(spamCount > 0 || showSpam) && (
          <Link
            href={showSpam ? "/admin/messages" : "/admin/messages?spam=1"}
            className="text-sm text-muted underline"
          >
            {showSpam ? t("hideSpam") : t("showSpam", { count: spamCount })}
          </Link>
        )}
      </div>

      {messages.length === 0 ? (
        <p className="text-sm text-muted">{t("noMessages")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {messages.map((m) => {
            const sent = repliesFor(m.id);
            // Scored at render time rather than stored, so a correction
            // to the rules re-judges every message, old ones included.
            // It flags only: nothing is hidden or answered on its say-so.
            const { likelySpam } = scoreMessage({
              message: m.message,
              email: m.email,
              topic: m.topic,
              userId: m.user_id,
            });
            return (
              <li
                key={m.id}
                className={`flex flex-col gap-2 rounded-2xl border bg-surface p-4 ${
                  m.handled || m.spam
                    ? "border-border opacity-60"
                    : "border-primary/50"
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm">
                    <span className="font-medium">{m.name}</span>{" "}
                    <a
                      href={`mailto:${m.email}`}
                      className="text-muted underline"
                      dir="ltr"
                    >
                      {m.email}
                    </a>
                  </p>
                  <time className="text-xs text-muted" dateTime={m.created_at}>
                    {new Date(m.created_at).toLocaleString(locale)}
                  </time>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`rounded-sm border px-2 py-0.5 ${
                      m.topic === "safety"
                        ? "border-clay/40 text-clay"
                        : "border-border text-muted"
                    }`}
                  >
                    {tContact(`topic_${m.topic}`)}
                  </span>
                  {m.spam && (
                    <span className="rounded-sm border border-border px-2 py-0.5 text-muted">
                      {t("spamBadge")}
                    </span>
                  )}
                  {likelySpam && !m.spam && (
                    <span className="rounded-sm border border-border px-2 py-0.5 text-muted">
                      {t("likelySpamBadge")}
                    </span>
                  )}
                  {sent.length > 0 && (
                    <span className="rounded-sm border border-border px-2 py-0.5 text-muted">
                      {t("repliedBadge")}
                    </span>
                  )}
                  {m.handled && (
                    <span className="rounded-sm border border-border px-2 py-0.5 text-muted">
                      {t("handledBadge")}
                    </span>
                  )}
                  {m.user_id && (
                    <Link
                      href={`/admin/profiles/${m.user_id}`}
                      className="rounded-sm border border-border px-2 py-0.5 text-muted underline"
                    >
                      {t("viewSenderProfile")}
                    </Link>
                  )}
                </div>

                <p className="text-sm whitespace-pre-wrap">{m.message}</p>

                {sent.length > 0 && (
                  <ul className="flex flex-col gap-2 border-s-2 border-border ps-3">
                    {sent.map((r) => (
                      <li key={r.id} className="flex flex-col gap-1">
                        <p className="text-xs text-muted">
                          {t("replySentAt", {
                            date: new Date(r.created_at).toLocaleString(locale),
                          })}
                        </p>
                        <p className="text-sm whitespace-pre-wrap">{r.body}</p>
                        {!r.email_sent && (
                          <p className="text-xs text-clay">
                            {t("replyEmailFailed")}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                <AdminMessageActions
                  messageId={m.id}
                  handled={m.handled}
                  spam={m.spam}
                  email={m.email}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
