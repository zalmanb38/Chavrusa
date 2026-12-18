// Traditional, subject-specific order of the Meforshim on a Sefer page (from commentary-order.json), instead of alphabetical.
// Pure and stable: it only reorders. Every resource stays, and commentaries not named keep their existing relative order, after the
// named classical ones and before the supplementary study aids.

export interface CommentaryOrderTable {
  tiers: Record<string, string[]>;
  supplementary: string[];
}

const norm = (s: string): string => s.toLowerCase().replace(/[’'`]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** The commentator in a resource title: the words before " on " ("Rashi on Bereishis" gives "Rashi"). */
export function commentatorOf(title: string): string {
  return title.split(/ on | al | to /)[0] ?? title;
}

function rankIn(list: readonly string[], name: string): number {
  const n = norm(name);
  for (let i = 0; i < list.length; i++) {
    const t = norm(list[i]);
    if (n === t || n.startsWith(t + " ")) return i;
  }
  return -1;
}

/** Rank of one commentary: named classical first (by list position), then unnamed, then supplementary. */
export function commentaryRank(title: string, category: string, table: CommentaryOrderTable): number {
  const name = commentatorOf(title);
  if (rankIn(table.supplementary, name) >= 0) return 2000;
  const list = table.tiers[category];
  const i = list ? rankIn(list, name) : -1;
  return i >= 0 ? i : 1000;
}

/** A stable reordering; the same entries come back. */
export function orderCommentary<T>(entries: readonly T[], titleOf: (e: T) => string, category: string, table: CommentaryOrderTable): T[] {
  return entries
    .map((e, i) => ({ e, i, r: commentaryRank(titleOf(e), category, table) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.e);
}
