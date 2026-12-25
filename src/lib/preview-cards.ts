import { isTopicKey } from "@/lib/profile-options";
import type { PreviewCard } from "@/components/BrowseWall";

/**
 * A card belongs in the signed-out preview only when all four of its boxes
 * (subject, when, language, place) have something to show.
 */
export function isCompleteCard(card: PreviewCard): boolean {
  return Boolean(
    (card.topics ?? []).some(isTopicKey) &&
      (card.time_of_day || card.frequency || Number(card.session_length) > 0) &&
      (card.languages?.length || card.study_languages?.length) &&
      (card.city || card.region || (card.country && card.country !== "OTHER") || card.preference),
  );
}
