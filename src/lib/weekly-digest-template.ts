import { isTopicKey, OTHER_TOPIC, type TopicKey } from "@/lib/profile-options";
import { routing } from "@/i18n/routing";

// Template-only data. Routing and provider metadata stay outside this object.
// Browse paths below select subjects. Browse has no weekly arrival filter yet.
export function weeklyDigestTemplateData(row: {
  profile_name: string | null;
  new_member_count: number;
  shared_topics: string[] | null;
}, locale: string) {
  const validLocale = routing.locales.find(value => value === locale);
  const topics = [...new Set(row.shared_topics ?? [])];
  const validSubject = (key: string): key is TopicKey => isTopicKey(key) && key !== OTHER_TOPIC;
  if (!validLocale || !Number.isSafeInteger(row.new_member_count) || row.new_member_count < 1 ||
      !topics.length || !topics.every(validSubject)) return null;
  const browse = (keys: readonly string[]) => {
    const params = new URLSearchParams();
    for (const key of keys) params.append("topic", key);
    return `/${validLocale}/browse?${params}`;
  };
  return {
    profileName: row.profile_name?.trim() || null,
    locale: validLocale,
    matchingCount: row.new_member_count,
    subjects: topics.map(id => ({ id, browsePath: browse([id]) })),
    primaryBrowsePath: browse(topics),
  };
}
