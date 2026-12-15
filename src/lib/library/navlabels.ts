// Accessible names for the two navigation landmarks on a subject page (the Talmud selector and the Seder/collection
// navigation). Landmarks of the same kind must not share one name.
//
// WORDING AWAITING APPROVAL: the keys "talmudNav" and "collectionsNav" are not in the copy yet. Until Zalman approves
// the exact en/he/fr/es text (see docs/wording-proposals/library-nav-landmarks.md) and the keys are added, the
// fallbacks below apply. They use only strings that already exist, so nothing unapproved ships.

type Translate = ((key: string) => string) & { has: (key: string) => boolean };

export function subjectNavLabels(t: Translate, subject: string, hasTalmudSelector: boolean): { talmud: string; collections: string } {
  return {
    // Fallback: the subject name, as before.
    talmud: t.has("talmudNav") ? t("talmudNav") : subject,
    // Fallback: the existing "explore by Sefer or subject" label, but only where it would otherwise duplicate the
    // Talmud selector's name; every other subject page keeps the subject name unchanged.
    collections: t.has("collectionsNav") ? t("collectionsNav") : hasTalmudSelector ? t("subjectsH") : subject,
  };
}
