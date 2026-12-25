import { useLocale, useTranslations } from "next-intl";
import { OTHER_TOPIC, isTopicKey, type TopicKey } from "@/lib/profile-options";
import { topicTitle } from "@/lib/topic-names";

/** Keys a request can name: the ones the site still offers, never "other". */
function keys(topics: readonly string[] | null | undefined): TopicKey[] {
  return (topics ?? []).filter(
    (topic): topic is TopicKey => isTopicKey(topic) && topic !== OTHER_TOPIC,
  );
}

function Chips({ topics }: { topics: TopicKey[] }) {
  const locale = useLocale();
  return (
    <ul className="flex flex-wrap gap-2">
      {topics.map((topic) => (
        <li
          key={topic}
          className="border border-slate-200 bg-slate-100 px-3 py-1 text-[15px] text-slate-700"
        >
          {topicTitle(topic, locale)}
        </li>
      ))}
    </ul>
  );
}

/**
 * What a Connect Request said it was for, as it was sent.
 *
 * - `incoming`: "Would like to learn with you" and the chosen subjects, or
 *   a quiet "No specific subject" for a plain (or older) request, then the
 *   sender's other profile subjects as a muted line.
 * - `outgoing`: one muted line, only when subjects were named.
 * - `accepted`: "Requested subjects" and the chips, only when named. It
 *   records what was asked; it is not a commitment to every subject.
 *
 * A request's subjects are a snapshot. Keys the site has since retired are
 * dropped, and if none are left the request reads as a plain one.
 */
export default function RequestedSubjects({
  variant,
  topics,
  senderTopics,
}: {
  variant: "incoming" | "outgoing" | "accepted";
  topics: readonly string[] | null | undefined;
  /** Incoming only: the sender's profile subjects, for "Also interested in". */
  senderTopics?: readonly string[] | null;
}) {
  const t = useTranslations("Requests");
  const locale = useLocale();
  const named = keys(topics);

  if (variant === "incoming") {
    const rest = keys(senderTopics).filter((topic) => !named.includes(topic));
    return (
      <div className="flex flex-col gap-1.5 pt-1">
        <p className="text-[13.5px] text-muted">{t("wouldLikeToLearn")}</p>
        {named.length > 0 ? (
          <Chips topics={named} />
        ) : (
          <p>
            <span className="inline-block border border-dashed border-border px-3 py-1 text-[15px] text-muted">
              {t("noSpecificSubject")}
            </span>
          </p>
        )}
        {named.length > 0 && rest.length > 0 && (
          <p className="text-[13.5px] text-muted">
            {t("alsoInterestedIn", {
              list: rest.map((topic) => topicTitle(topic, locale)).join(", "),
            })}
          </p>
        )}
      </div>
    );
  }

  if (named.length === 0) return null;

  if (variant === "outgoing") {
    return (
      <p className="text-[13px] text-muted">
        {t("youAskedToLearn")}{" "}
        {named.map((topic) => topicTitle(topic, locale)).join(", ")}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 pt-1">
      <p className="text-[13.5px] text-muted">{t("requestedSubjects")}</p>
      <Chips topics={named} />
    </div>
  );
}
