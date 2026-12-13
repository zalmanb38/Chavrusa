// Provider order for comparable learning choices: Chabad.org first, then Sefaria, then every other provider alphabetically.
// Pure and import-free, so the tests can load it. It only reorders; it never merges, hides or renames a resource.

const FIRST = ["chabad.org", "sefaria"];

/** Sort rank: 0 Chabad.org, 1 Sefaria, 2 everything else (then by name). */
export function providerRank(provider: string): number {
  const p = provider.trim().toLowerCase();
  const i = FIRST.indexOf(p);
  return i === -1 ? FIRST.length : i;
}

export function compareProviders(a: string, b: string): number {
  return providerRank(a) - providerRank(b) || a.localeCompare(b, "en", { sensitivity: "base" });
}

/**
 * Within each run of items that share the same `key` (the same relationship, section and reference scope), put the providers in
 * the documented order. Runs keep their place in the list, and an item whose key is unique never moves, so relevance
 * ranking and canonical reference order are untouched.
 */
export function orderChoices<T>(items: readonly T[], keyOf: (item: T) => string, providerOf: (item: T) => string): T[] {
  const slots = new Map<string, number[]>();
  items.forEach((item, i) => {
    const k = keyOf(item);
    const s = slots.get(k);
    if (s) s.push(i);
    else slots.set(k, [i]);
  });
  const out = [...items];
  for (const idx of slots.values()) {
    if (idx.length < 2) continue;
    const sorted = idx.map((i) => items[i]).sort((a, b) => compareProviders(providerOf(a), providerOf(b)));
    idx.forEach((slot, n) => (out[slot] = sorted[n]));
  }
  return out;
}

/**
 * Collapse resources into one row with several provider buttons ONLY where an approved equivalence group lists them
 * together. A group is a list of resource IDs that the editors verified as the same text for the same relationship,
 * section, range, edition, format and scope. Anything not in an approved group stays its own row.
 */
export function groupApproved<T>(items: readonly T[], idOf: (item: T) => string, approved: readonly (readonly string[])[]): T[][] {
  const groupOf = new Map<string, readonly string[]>();
  for (const g of approved) if (g.length > 1) for (const id of g) groupOf.set(id, g);
  const byId = new Map(items.map((it) => [idOf(it), it]));
  const placed = new Set<string>();
  const rows: T[][] = [];
  for (const it of items) {
    const id = idOf(it);
    if (placed.has(id)) continue;
    const g = groupOf.get(id);
    const members = g ? g.filter((m) => byId.has(m)) : [id];
    members.forEach((m) => placed.add(m));
    rows.push(members.map((m) => byId.get(m) as T));
  }
  return rows;
}
