import {
  OTHER_TOPIC,
  isTopicKey,
  type TopicKey,
} from "@/lib/profile-options";

// Which subjects a Connect Request can name, and how a choice is cleaned
// before it is sent. The database re-checks everything here (migration
// 0047), so this is about offering the right list and failing politely,
// not about being the last line of defence.

/** Kept equal to the cap in migration 0047's trigger and column check. */
export const MAX_CONNECT_SUBJECTS = 8;

/** The error text migration 0047 raises for every rejected subject list. */
export const INVALID_SUBJECTS_ERROR = "invalid_connect_subjects";

export interface OfferedSubjects {
  /** In both profiles. */
  shared: TopicKey[];
  /** On the recipient's profile only. */
  others: TopicKey[];
}

function selectable(topics: readonly string[] | null | undefined): TopicKey[] {
  const seen = new Set<string>();
  const out: TopicKey[] = [];
  for (const topic of topics ?? []) {
    // "Other" is the member's own free text, so it cannot be named as a
    // subject; keys the site no longer offers are dropped.
    if (!isTopicKey(topic) || topic === OTHER_TOPIC || seen.has(topic)) continue;
    seen.add(topic);
    out.push(topic);
  }
  return out;
}

/**
 * The recipient's selectable subjects, split into those the viewer also
 * lists and the rest. Order within each part follows the recipient's
 * profile, which is stored in catalogue order.
 */
export function offeredSubjects(
  recipientTopics: readonly string[] | null | undefined,
  viewerTopics: readonly string[] | null | undefined,
): OfferedSubjects {
  const mine = new Set(selectable(viewerTopics));
  const theirs = selectable(recipientTopics);
  return {
    shared: theirs.filter((topic) => mine.has(topic)),
    others: theirs.filter((topic) => !mine.has(topic)),
  };
}

/** Whether there is anything to choose from. None means a plain request. */
export function hasOfferedSubjects(offered: OfferedSubjects): boolean {
  return offered.shared.length + offered.others.length > 0;
}

/**
 * A choice as it is sent: only subjects that were on offer, each once,
 * in the order they were offered, and no more than the cap.
 */
export function cleanSelection(
  selected: Iterable<string>,
  offered: OfferedSubjects,
): TopicKey[] {
  const wanted = new Set(selected);
  return [...offered.shared, ...offered.others]
    .filter((topic) => wanted.has(topic))
    .slice(0, MAX_CONNECT_SUBJECTS);
}

/** True when a failed insert was the database refusing the subjects. */
export function isInvalidSubjectsError(
  error: { message?: string } | null | undefined,
): boolean {
  return Boolean(error?.message?.includes(INVALID_SUBJECTS_ERROR));
}
