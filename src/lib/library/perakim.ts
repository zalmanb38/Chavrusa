// Bavli Perek → Daf mapping. The table (src/content/library/bavli-perakim.json) is Sefaria's own "Chapters" alternate structure for each
// tractate, fetched from the published index and checked: every tractate in structures.json is mapped, the first Perek starts at the
// tractate's first amud, the last ends at its last amud, and consecutive Perakim touch or share an amud. Nothing is guessed.
// Pure and import-free: the caller passes the table (see perakimdata.ts).

export interface Perek {
  n: number;
  he: string;
  en: string;
  from: [number, "a" | "b"];
  to: [number, "a" | "b"];
}

export type PerakimTable = Record<string, { slug: string; chapters: Perek[] }>;

const pos = (d: number, a: "a" | "b") => d * 2 + (a === "b" ? 1 : 0);

/** The Perakim of a Bavli tractate, in order, or null when none are mapped. */
export function perakimOf(table: PerakimTable | null | undefined, workId: string): readonly Perek[] | null {
  return table && Object.hasOwn(table, workId) ? table[workId].chapters : null;
}

/** One Perek by number (1-based), or null. */
export function perekByNumber(table: PerakimTable | null | undefined, workId: string, n: number): Perek | null {
  const list = perakimOf(table, workId);
  return list && Number.isInteger(n) && n >= 1 && n <= list.length ? list[n - 1] : null;
}

/** The Perek that contains a daf and amud (the shared amud at a boundary belongs to the Perek that starts it), or null. */
export function perekAt(table: PerakimTable | null | undefined, workId: string, daf: number, amud: "a" | "b"): Perek | null {
  const list = perakimOf(table, workId);
  if (!list) return null;
  const p = pos(daf, amud);
  let found: Perek | null = null;
  for (const c of list) if (pos(...c.from) <= p && p <= pos(...c.to)) found = c;
  return found;
}
