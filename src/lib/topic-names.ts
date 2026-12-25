import {
  OTHER_TOPIC,
  isTopicKey,
  type TopicKey,
} from "@/lib/profile-options";
// Subject names are proper nouns, so a person scanning the site wants the
// Hebrew and the transliteration together whatever language the rest of
// the page is in. Both names are read straight out of the message
// catalogues rather than kept in a second list here, so the names stay in
// one place. Importing the catalogues (instead of translating through
// `useTranslations`) is what lets a Client Component show a locale other
// than the one it is rendering in.
import enMessages from "../../messages/en.json";
import heMessages from "../../messages/he.json";

const EN = enMessages.Topics as Record<TopicKey, string>;
const HE = heMessages.Topics as Record<TopicKey, string>;

export function topicNameEn(key: TopicKey): string {
  return EN[key];
}

export function topicNameHe(key: TopicKey): string {
  return HE[key];
}

/**
 * Both names of a subject, side by side, with the page's own direction
 * first so the pair reads outward from the text it sits in rather than
 * being reordered by the bidi algorithm.
 */
export function topicName(key: TopicKey, locale: string): string {
  return locale === "he"
    ? `${HE[key]} · ${EN[key]}`
    : `${EN[key]} · ${HE[key]}`;
}

/** Copied from each catalogue (Topics.other). */
const OTHER_NAMES: Record<string, string> = {"en":"Other","he":"עוד","fr":"Autre","es":"Otro"};

/**
 * The one visible name of a subject on the website: the Hebrew one, in every
 * language (owner's Hebrew-first rule). "Other" is an ordinary word, not a Torah
 * name, so it stays in the page's language. Emails keep topicName() below.
 */
export function topicTitle(key: TopicKey, locale: string): string {
  return key === OTHER_TOPIC ? (OTHER_NAMES[locale] ?? EN[key]) : HE[key];
}

/**
 * Turns a stored topic list into display labels, substituting the user's
 * own words for "Other" and dropping keys that are no longer offered.
 */
export function topicLabels(
  topics: string[] | null | undefined,
  topicOther: string | null | undefined,
  locale: string,
): string[] {
  return (topics ?? []).filter(isTopicKey).map((key) => {
    if (key === OTHER_TOPIC) {
      const custom = topicOther?.trim();
      return custom && custom.length > 0 ? custom : topicTitle(key, locale);
    }
    return topicTitle(key, locale);
  });
}

/**
 * The Hebrew name alone, for places where the pair is too much text.
 *
 * Browse rows list several subjects each, and the second name doubles the
 * width of every one of them for a reader who recognises the first. The
 * fuller view still shows both, so the transliteration is a click away
 * rather than gone.
 */
export function topicLabelsHe(
  topics: string[] | null | undefined,
  topicOther: string | null | undefined,
): string[] {
  return (topics ?? []).filter(isTopicKey).map((key) => {
    if (key === OTHER_TOPIC) {
      const custom = topicOther?.trim();
      return custom && custom.length > 0 ? custom : topicNameHe(key);
    }
    return topicNameHe(key);
  });
}
