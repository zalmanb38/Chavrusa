import { isTopicKey, OTHER_TOPIC, type TopicKey } from "@/lib/profile-options";
import { routing } from "@/i18n/routing";

// Construct only an internal, locale-qualified Browse destination.
export function editionBrowsePath(locale: string, week: unknown, topic?: unknown): string | null {
  if (!routing.locales.some(value => value === locale) || typeof week !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(week)) return null;
  const day = new Date(week + "T12:00:00Z");
  if (day.getUTCDay() !== 0 || day.toISOString().slice(0,10) !== week) return null;
  if (topic !== undefined && (typeof topic !== "string" || !isTopicKey(topic) || topic === OTHER_TOPIC)) return null;
  const params = new URLSearchParams({ edition: week });
  if (typeof topic === "string") params.set("editionTopic", topic);
  return `/${locale}/browse?${params}`;
}

export function weeklyDigestTemplateData(row: {
  profile_name: string | null;
  new_member_count: number;
  shared_topics: string[] | null;
}, locale: string, week: string) {
  const validLocale = routing.locales.find(value => value === locale);
  const topics = [...new Set(row.shared_topics ?? [])];
  const validSubject = (key: string): key is TopicKey => isTopicKey(key) && key !== OTHER_TOPIC;
  if (!validLocale || !Number.isSafeInteger(row.new_member_count) || row.new_member_count < 1 ||
      !topics.length || !topics.every(validSubject)) return null;
  const primaryBrowsePath = editionBrowsePath(locale,week);
  if (!primaryBrowsePath) return null;
  return {
    profileName: row.profile_name?.trim() || null,
    locale: validLocale,
    matchingCount: row.new_member_count,
    subjects: topics.map(id => ({ id, browsePath: editionBrowsePath(locale,week,id)! })),
    primaryBrowsePath,
  };
}
