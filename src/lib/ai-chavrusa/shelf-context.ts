// What from My Shelf can start an AI Chavrusa session. Learning-in-progress and
// saved items first; only items that resolve to a Sefer in the current catalogue.

import { resolveKey } from "../learning-center/item-key";
import type { Projection } from "../library/types";

export interface ShelfChoice {
  key: string;
  workId: string;
  /** "2a", "3:2" for a saved place in a Sefer; null for a whole Sefer or resource. */
  reference: string | null;
  title: string;
}

interface Row {
  item_key: string;
  status: "saved" | "learning" | "done";
  updated_at: string;
}

const ORDER = { learning: 0, saved: 1, done: 2 } as const;

export function shelfChoices(rows: readonly Row[], projection: Projection | null, limit = 12): ShelfChoice[] {
  if (!projection) return [];
  const out: ShelfChoice[] = [];
  const seen = new Set<string>();
  const sorted = [...rows].sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.updated_at < b.updated_at ? 1 : -1));
  for (const r of sorted) {
    if (out.length >= limit) break;
    const item = resolveKey(r.item_key, projection);
    if (!item?.work) continue; // withdrawn, a pathway, or a resource with no Sefer
    const reference = item.kind === "ref" && item.scope
      ? item.scope.scheme === "bavli" ? `${item.scope.daf}${item.scope.amud}` : item.scope.parts.join(":")
      : null;
    const id = `${item.work.id}@${reference ?? ""}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ key: r.item_key, workId: item.work.id, reference, title: reference ? `${item.work.title} ${reference}` : item.work.title });
  }
  return out;
}
