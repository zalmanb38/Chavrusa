// From a Sefer on the shelf to a subject a member can look for a chavrusa in.
// Reuses the site's existing subject keys (profile-options TOPIC_KEYS), so the
// Browse filter and Connect dialog need no new vocabulary. Null when no
// subject fits honestly; nothing is guessed.

import type { Work } from "../library/types";

export function topicForWork(work: Pick<Work, "id" | "title" | "category" | "collection">): string | null {
  switch (work.category) {
    case "Tanach":
      return work.collection === "Chumash" ? "chumash" : work.collection === "Neviim" ? "novi" : null;
    case "Gemara":
      return "gemara";
    case "Mishnah":
      return "mishnah";
    case "Halacha":
      return "halacha";
    case "Rambam":
      return "rambam";
    case "Chabad Chassidus":
    case "Chassidus":
      return /tanya/i.test(work.title) ? "tanya" : "chassidus";
    case "Mussar and Hashkafa":
      if (/shaar habitachon/i.test(work.title)) return "shaarHabitachon";
      if (/chovos halevavos/i.test(work.title)) return "chovosHalevavos";
      if (/mesillas yesharim/i.test(work.title)) return "mesillasYesharim";
      return null;
    default:
      return null;
  }
}

export function browseHrefForTopic(topic: string | null): string {
  return topic ? `/browse?topic=${encodeURIComponent(topic)}` : "/browse";
}
