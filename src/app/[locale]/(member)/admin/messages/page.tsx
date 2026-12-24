import { getTranslations, setRequestLocale } from "next-intl/server";
import UserText from "@/components/UserText";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/lib/admin";
import AdminTabs from "@/components/AdminTabs";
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

const TABS = ["open", "handled", "spam", "all"] as const;
type Tab = (typeof TABS)[number];

export default async function AdminMessagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const { tab: tabParam, spam: spamParam } = await searchParams;
  // ?spam=1 was the old way in; keep it working so a bookmarked link
  // still lands on the spam list rather than silently on the queue.
  const tab: Tab = TABS.includes(tabParam as Tab)
    ? (tabParam as Tab)
    : spamParam === "1"
      ? "spam"
      : "open";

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
  const countFor = {
    open: all.filter((m) => !m.handled && !m.spam).length,
    handled: all.filter((m) => m.handled && !m.spam).length,
    // Spam is hidden rather than deleted, so a wrongly flagged message is
    // one tab away from coming back.
    spam: all.filter((m) => m.spam).length,
    all: all.length,
  } as const;

  const messages = all.filter((m) => {
    if (tab === "all") return true;
    if (tab === "spam") return m.spam;
    if (tab === "handled") return m.handled && !m.spam;
    return !m.handled && !m.spam;
  });

  const { data: replyData } = await supabase
    .from("contact_message_replies")
    .select("id, message_id, body, email_sent, created_at")
    .order("created_at", { ascending: true });

  const replies = (replyData ?? []) as ContactReply[];
  const repliesFor = (messageId: string) =>
    replies.filter((r) => r.message_id === messageId);

  const tabLabel = {
    open: t("tabAwaitingReply"),
    handled: t("handledBadge"),
    spam: t("spamBadge"),
    all: t("filterAll"),
  } as const;

  const badgeClass =
    "rounded-sm border border-border px-1.5 py-px text-[12px] text-muted";

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 px-6 py-7 sm:px-10">
      <div className="flex flex-col gap-3">
        <h1 className="text-[22px] font-semibold sm:text-[24px]">
          {t("messagesTitle")}
        </h1>
        <AdminTabs />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2 text-[13px]">
        {TABS.map((name) => (
          <Link
            key={name}
            href={{ pathname: "/admin/messages", query: { tab: name } }}
            className={
              name === tab
                ? "rounded-sm bg-primary px-3 py-1 font-semibold text-primary-foreground"
                : "rounded-sm border border-border px-3 py-1"
            }
          >
            {tabLabel[name]} ({countFor[name]})
          </Link>
        ))}
      </div>

      {messages.length === 0 ? (
        <p className="text-sm text-muted">{t("noMessages")}</p>
      ) : (
        <ul className="flex flex-col border-t border-border">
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

            // In "All", what is already dealt with shrinks to one line, so
            // the list stays a queue rather than an archive.
            const collapsed = tab === "all" && (m.handled || m.spam);

            const topicPill = (
              <span
                className={`rounded-sm border px-1.5 py-px text-[12px] ${
                  m.topic === "safety"
                    ? "border-clay/40 text-clay-text"
                    : "border-border text-muted"
                }`}
              >
                {tContact(`topic_${m.topic}`)}
              </span>
            );

            if (collapsed) {
              return (
                <li
                  key={m.id}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border py-2 text-[14px] opacity-70"
                >
                  {topicPill}
                  <span className="font-medium">
                    <UserText>{m.name}</UserText>
                  </span>
                  <span className="hidden min-w-0 flex-1 truncate text-[13.5px] text-muted sm:block">
                    <UserText>{m.message}</UserText>
                  </span>
                  {m.spam && <span className={badgeClass}>{t("spamBadge")}</span>}
                  {sent.length > 0 && (
                    <span className={badgeClass}>{t("repliedBadge")}</span>
                  )}
                  {m.handled && (
                    <span className={badgeClass}>{t("handledBadge")}</span>
                  )}
                  <time
                    className="text-[13px] text-muted tabular-nums"
                    dateTime={m.created_at}
                  >
                    {new Date(m.created_at).toLocaleString(locale)}
                  </time>
                </li>
              );
            }

            return (
              <li
                key={m.id}
                className={`flex flex-col gap-1.5 border-b border-border py-3 ${
                  m.handled || m.spam ? "opacity-70" : ""
                }`}
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  {topicPill}
                  <span className="font-medium">
                    <UserText>{m.name}</UserText>
                  </span>
                  <a
                    href={`mailto:${m.email}`}
                    className="text-[13px] text-muted underline"
                    dir="ltr"
                  >
                    <UserText>{m.email}</UserText>
                  </a>
                  {m.spam && <span className={badgeClass}>{t("spamBadge")}</span>}
                  {likelySpam && !m.spam && (
                    <span className={badgeClass}>{t("likelySpamBadge")}</span>
                  )}
                  {sent.length > 0 && (
                    <span className={badgeClass}>{t("repliedBadge")}</span>
                  )}
                  {m.handled && (
                    <span className={badgeClass}>{t("handledBadge")}</span>
                  )}
                  {m.user_id && (
                    <Link
                      href={`/admin/profiles/${m.user_id}`}
                      className="text-[12px] text-primary underline"
                    >
                      {t("viewSenderProfile")}
                    </Link>
                  )}
                  <time
                    className="ms-auto text-[13px] text-muted tabular-nums"
                    dateTime={m.created_at}
                  >
                    {new Date(m.created_at).toLocaleString(locale)}
                  </time>
                </div>

                <p className="max-w-[85ch] text-[14.5px] whitespace-pre-wrap">
                  <UserText>{m.message}</UserText>
                </p>

                {sent.length > 0 && (
                  <ul className="flex flex-col gap-2 border-s-2 border-border ps-3">
                    {sent.map((r) => (
                      <li key={r.id} className="flex flex-col gap-1">
                        <p className="text-xs text-muted">
                          {t("replySentAt", {
                            date: new Date(r.created_at).toLocaleString(locale),
                          })}
                        </p>
                        <p className="max-w-[85ch] text-sm whitespace-pre-wrap">
                          <UserText>{r.body}</UserText>
                        </p>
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
