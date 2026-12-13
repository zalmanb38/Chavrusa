// Chumash learning entries (Weekly Parsha, Shnayim Mikra v'Echad Targum, Haftaros, Learn Trop).
// They are not catalogue records and not Sefarim: they never count as Sefarim and never enter the catalogue or manifest.
// An entry is shown only when it is approved, or when a local draft preview is switched on (see draftgate); otherwise nothing shows.

export interface LearningEntry {
  id: string;
  kind: "weeklyParsha" | "shnayimMikra" | "haftaros" | "learnTrop";
  provider: string;
  url: string;
  approved: boolean;
  hebrew: string;
  title: Record<string, string>;
}

export function visibleLearning(entries: readonly LearningEntry[], draft: boolean): LearningEntry[] {
  return entries.filter((e) => (e.approved || draft) && /^https:\/\//.test(e.url));
}

/** Titles in the page's locale; Hebrew pages show the Hebrew only. */
export function learningTitle(e: LearningEntry, locale: string): { primary: string; secondary: string | null } {
  if (locale === "he") return { primary: e.hebrew, secondary: null };
  return { primary: e.hebrew, secondary: e.title[locale] ?? e.title.en };
}
