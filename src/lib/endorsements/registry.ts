import "server-only";
import { readFileSync } from "node:fs";
import type { Locale } from "@/i18n/routing";
import { ENDORSEMENTS } from "@/content/endorsements/entries";
import type {
  EndorsementEntry,
  EndorsementLetter,
} from "./types";

/**
 * Local design review only: ENDORSEMENTS_PREVIEW_FILE points at a JSON array
 * of entries kept OUTSIDE the repository (the repository is public and an
 * unapproved letter must not be committed to it). It is ignored on Vercel
 * and never read unless the variable is set.
 */
function previewEntries(): EndorsementEntry[] {
  const file = process.env.ENDORSEMENTS_PREVIEW_FILE;
  if (!file || process.env.VERCEL) return [];
  try {
    return JSON.parse(readFileSync(file, "utf8")) as EndorsementEntry[];
  } catch {
    return [];
  }
}

function isPublishable(e: EndorsementEntry): boolean {
  return e.approval.status === "approved" && e.approval.publicationPermission === true;
}

const byOrder = (a: EndorsementEntry, b: EndorsementEntry) => a.order - b.order;

/** Every entry that may be shown, in display order. */
export function getPublishedEndorsements(): EndorsementEntry[] {
  const preview = previewEntries();
  const ids = new Set(preview.map((e) => e.id));
  return [...preview, ...ENDORSEMENTS.filter((e) => isPublishable(e) && !ids.has(e.id))].sort(byOrder);
}

/** The entry for the homepage: the first featured one, else none. */
export function getFeaturedEndorsement(): EndorsementEntry | null {
  const all = getPublishedEndorsements();
  return all.find((e) => e.featured) ?? null;
}

export type LocalizedEndorsement = {
  entry: EndorsementEntry;
  excerpt: string;
  letter?: EndorsementLetter;
  /** True when the reader's language differs and no authorized translation exists. */
  shownInOriginal: boolean;
  /** Language of the text actually shown. */
  textLanguage: Locale;
};

/**
 * Picks the text for a reader. A translation is used only when it has been
 * reviewed and authorized; otherwise the original is shown unchanged.
 */
export function localize(entry: EndorsementEntry, locale: string): LocalizedEndorsement {
  const tr = entry.translations?.[locale as Locale];
  if (locale !== entry.language && tr && tr.authorized && tr.reviewedBy) {
    return {
      entry,
      excerpt: tr.excerpt ?? entry.excerpt,
      letter: tr.letter ?? entry.letter,
      shownInOriginal: !tr.excerpt && !tr.letter,
      textLanguage: tr.excerpt || tr.letter ? (locale as Locale) : entry.language,
    };
  }
  return {
    entry,
    excerpt: entry.excerpt,
    letter: entry.letter,
    shownInOriginal: locale !== entry.language,
    textLanguage: entry.language,
  };
}
