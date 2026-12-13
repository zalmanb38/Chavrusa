// Ordering and the featured card.
//
// Order: approved (everything here is) → exact reference coverage → the
// learner's language preference → the learner's chosen format → editorial
// order. Never alphabetical, never most-recently-verified.
//
// A card is featured only when it wins on stated, verified reasons. Equal
// exact matches stay equal: no featured card is shown for a tie.

import type { Classified } from "./classify";
import type { Format, Relevance } from "./types";

export interface Preferences {
  /** Verified-language codes, in preference order. Unknown is never a match. */
  languages: string[];
  format: Format | null;
}

const TIER: Record<Relevance, number> = { exact: 0, partial: 1, related: 2, discovery: 3 };

function languageRank(c: Classified, prefs: Preferences): number {
  const lang = c.resource.language;
  if (!lang || prefs.languages.length === 0) return prefs.languages.length;
  const i = prefs.languages.indexOf(lang);
  return i === -1 ? prefs.languages.length : i;
}

function formatMatches(c: Classified, prefs: Preferences): boolean {
  return !!prefs.format && c.resource.format === prefs.format;
}

export function rankResults(items: readonly Classified[], prefs: Preferences): Classified[] {
  return [...items].sort((a, b) => {
    const t = TIER[a.relevance] - TIER[b.relevance];
    if (t !== 0) return t;
    const l = languageRank(a, prefs) - languageRank(b, prefs);
    if (l !== 0) return l;
    const f = Number(formatMatches(b, prefs)) - Number(formatMatches(a, prefs));
    if (f !== 0) return f;
    return a.resource.order - b.resource.order;
  });
}

export type FeaturedReason = "exact" | "language" | "format";

export interface Featured {
  item: Classified;
  reasons: FeaturedReason[];
}

/**
 * The featured card, or null. It must be the only exact match left after the
 * learner's verified preferences are applied, so the caption can name real
 * reasons. With a single exact match and no preferences it is featured for
 * being the exact match alone.
 */
export function pickFeatured(
  ranked: readonly Classified[],
  prefs: Preferences,
): Featured | null {
  const exact = ranked.filter((c) => c.relevance === "exact");
  if (exact.length === 0) return null;
  if (exact.length === 1) {
    const item = exact[0];
    const reasons: FeaturedReason[] = ["exact"];
    if (item.resource.language && prefs.languages.includes(item.resource.language)) {
      reasons.push("language");
    }
    if (formatMatches(item, prefs)) reasons.push("format");
    return { item, reasons };
  }
  let pool = exact;
  const reasons: FeaturedReason[] = ["exact"];
  const langPool = pool.filter(
    (c) => c.resource.language && prefs.languages.includes(c.resource.language),
  );
  if (langPool.length > 0 && langPool.length < pool.length) {
    pool = langPool;
    reasons.push("language");
  }
  const formatPool = pool.filter((c) => formatMatches(c, prefs));
  if (formatPool.length > 0 && formatPool.length < pool.length) {
    pool = formatPool;
    reasons.push("format");
  }
  return pool.length === 1 ? { item: pool[0], reasons } : null;
}
