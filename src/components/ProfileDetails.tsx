"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  preferenceListKey,
  levelMessageKey,
  frequencyMessageKey,
  timeOfDayMessageKey,
  type Profile,
  type LanguageCode,
  type Preference,
  type Frequency,
  type TimeOfDay,
  ageRangeLabel,
  isTopicKey,
} from "@/lib/profile-options";
import { topicLabels } from "@/lib/topic-names";
import { formatLocationShort } from "@/lib/locations";
import { visibleAgeRange } from "@/lib/browse-filters";
import UserText from "@/components/UserText";

/**
 * Everything about a person that is safe to show before a match.
 *
 * Shared by Browse and the Requests page so the two can't describe the
 * same person differently. Note what isn't here: the full name, governed
 * by the match-reveal rule, and the photo, which an incoming request
 * shows beside the name rather than inside this block. Neither is ever
 * passed to this component.
 */
export type ProfileDetailFields = Pick<
  Profile,
  | "languages"
  | "study_languages"
  | "topics"
  | "topic_other"
  | "topic_detail"
  | "level"
  | "city"
  | "country"
  | "region"
  | "neighborhood"
  | "preference"
  | "availability"
  | "age_range"
  | "frequency"
  | "time_of_day"
  | "session_length"
  | "blurb"
  | "hidden_fields"
>;

export function ProfileLocation({ profile }: { profile: ProfileDetailFields }) {
  const location = formatLocationShort(profile);
  return location ? (
    <span>
      <UserText>{location}</UserText>
    </span>
  ) : null;
}

/**
 * A tag.
 *
 * The handoff calls for these on result rows — "slate-blue tags for
 * subjects, neutral tags for level and languages" — and they do the job a
 * middot list couldn't: a subject is findable at a glance, because it has
 * an edge, rather than being a word inside a sentence of other words.
 */
function Tag({
  children,
  tone = "neutral",
  lang,
}: {
  children: React.ReactNode;
  tone?: "subject" | "shared" | "neutral";
  lang?: string;
}) {
  return (
    <span
      lang={lang}
      className={`px-2 py-0.5 text-[13px] leading-snug ${
        tone === "shared"
          ? "bg-brass-tint/60 font-medium text-brass-deep"
          : tone === "subject"
            ? "bg-slate-100 text-slate-700"
            : "bg-neutral-200 text-neutral-800"
      }`}
    >
      <UserText>{children}</UserText>
    </span>
  );
}

/** One labelled line, for the values that read as prose rather than tags. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
      <span className="text-[13px] tracking-[0.14em] text-muted uppercase">
        {label}
      </span>
      <span className="text-[14.5px] text-muted">
        <UserText>{children}</UserText>
      </span>
    </div>
  );
}

/**
 * Everything about a person that is safe to show before a match.
 *
 * Two bands of tags, then availability as a line. Tags carry the facts
 * that get scanned — what someone learns, at what level, in which
 * language — and the label/value grid is gone: it cost a fixed column of
 * width on every row to repeat words the tags now say for themselves.
 *
 * `compact` is for lists, where the job is scanning many people rather
 * than reading one — so it shows the subjects (in the reader's language and
 * Hebrew, shared ones first and tinted when `viewerTopics` is passed), how
 * often and when they'd meet, how the two of you would meet, and the
 * language spoken, leaving the rest — level, age, the language of the
 * text, the free-text note — to the fuller view behind "More info".
 */
export default function ProfileDetails({
  profile,
  compact = false,
  fullBlurb = false,
  viewerTopics,
}: {
  profile: ProfileDetailFields;
  compact?: boolean;
  /** Show the whole biography even in a list: somebody deciding on a request needs to read it. */
  fullBlurb?: boolean;
  /** The viewer's own subjects, so a shared one can be told apart from the rest. */
  viewerTopics?: readonly string[];
}) {
  const tProfile = useTranslations("Profile");
  const tLanguages = useTranslations("Languages");
  const locale = useLocale();

  const topics = topicLabels(profile.topics, profile.topic_other, locale);
  const topicKeys = (profile.topics ?? []).filter(isTopicKey);
  const sharedTopicSet = new Set(viewerTopics ?? []);
  const topicPairs = topicKeys.map((key, i) => ({
    key,
    label: topics[i],
    shared: sharedTopicSet.has(key),
  }));
  // Shared subjects first — the reason this person is worth a second
  // look belongs at the start of the row, not wherever it happened to
  // fall in their own list.
  const orderedTopics = viewerTopics
    ? [...topicPairs].sort((a, b) => Number(b.shared) - Number(a.shared))
    : topicPairs;
  const list = (codes: readonly Parameters<typeof tLanguages>[0][] | null | undefined) => (codes ?? []).map((c) => tLanguages(c)).join(", ");
  // On a list card, the language spoken is its own labelled line; the
  // language of the text is not repeated here — it stays a matching
  // signal and is still shown in full in the fuller view below "More
  // info", it just no longer costs a standalone row on every card.
  const spoken = compact ? list(profile.languages) : "";
  const text = !compact ? list(profile.study_languages) : "";
  const storedAge = visibleAgeRange(profile);
  const age = storedAge ? ageRangeLabel(storedAge, tProfile) : "";

  const facts = [
    // Level is not on a row: most people leave it empty, and an empty
    // column of its own was the widest thing on the card that said the
    // least. It is one line down in the fuller view, where a blank is
    // just a blank rather than a hole in a grid.
    !compact && profile.level && tProfile(levelMessageKey[profile.level]),
    tProfile(preferenceListKey[profile.preference as Preference]),
    !compact && age,
    !compact &&
      profile.languages?.length > 0 &&
      tProfile("speaksValue", {
        languages: profile.languages
          .map((l: LanguageCode) => tLanguages(l))
          .join(", "),
      }),
    !compact &&
      profile.study_languages?.length > 0 &&
      tProfile("studiesInValue", {
        languages: profile.study_languages
          .map((l) => tLanguages(l))
          .join(", "),
      }),
  ].filter(Boolean) as string[];

  const available = [
    profile.frequency &&
      tProfile(frequencyMessageKey[profile.frequency as Frequency]),
    profile.time_of_day &&
      tProfile(timeOfDayMessageKey[profile.time_of_day as TimeOfDay]),
    profile.session_length &&
      tProfile("sessionLengthValue", {
        minutes: Number(profile.session_length),
      }),
    // The free-text note is left for the fuller view: it can run long,
    // and the three structured facts above already answer "would our
    // schedules work" on the card itself.
    !compact && profile.availability?.trim(),
  ].filter(Boolean) as string[];

  return (
    <div className={`flex flex-col ${compact ? "gap-1.5" : "gap-2.5"}`}>
      {orderedTopics.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {orderedTopics.map(({ key, label, shared }) => (
            <Tag key={key} tone={shared ? "shared" : "subject"}>
              {label}
            </Tag>
          ))}
        </div>
      )}

      {facts.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {facts.map((fact) => (
            <Tag key={fact}>{fact}</Tag>
          ))}
        </div>
      )}

      {spoken && <Row label={tProfile("languagesShort")}>{spoken}</Row>}
      {!compact && text && <Row label={tProfile("studyLanguages")}>{text}</Row>}

      {!compact && profile.topic_detail?.trim() && (
        <Row label={tProfile("topicDetailShort")}>
          <UserText>{profile.topic_detail.trim()}</UserText>
        </Row>
      )}

      {available.length > 0 && (
        <Row label={tProfile("availableShort")}>{available.join(" · ")}</Row>
      )}

      {profile.blurb && (
        <p
          className={`max-w-[46em] border-s-2 border-brass ps-3 text-[14.5px] text-muted italic ${
            compact && !fullBlurb ? "line-clamp-1" : ""
          }`}
        >
          <UserText>{profile.blurb}</UserText>
        </p>
      )}
    </div>
  );
}
