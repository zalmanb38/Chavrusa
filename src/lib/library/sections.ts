// The four role sections of a Sefer page, built once and free of React so the rules (each card exactly once, roles per association,
// structured Meforshim first, empty sections omitted) can be tested on the whole catalogue.

import type { Classified } from "./classify";
import { ROLES, splitByRole, type Role } from "./roles";
import type { Mefarshim } from "./workview";
import type { Relevance, Work } from "./types";

export interface SectionEntry {
  item: Classified;
  kicker?: string;
  covers?: string;
  relation?: string;
}

export interface PageSection {
  role: Role;
  /** Stored resources of this role (what counts and headings use). */
  items: Classified[];
  /** Cards to draw: stored items plus, in Meforshim, the passage-specific and independent commentary cards. */
  entries: SectionEntry[];
}

export function buildSections(args: {
  ranked: readonly Classified[];
  mefarshim: readonly Mefarshim[];
  commentaries: readonly { work: Work; items: Classified[] }[];
  viewedWorkId: string;
  /** Provider ordering of one list (Chabad.org first, then Sefaria, then others). */
  order: (items: readonly Classified[]) => Classified[];
  covers: (m: Mefarshim) => string;
  relation: (m: Mefarshim) => string;
  /** A Direct link exists: Main Text is shown even when it has no stored card. */
  directLink?: boolean;
}): PageSection[] {
  const byRole = new Map<Role, Classified[]>(splitByRole(args.ranked, args.viewedWorkId).map((x) => [x.role, x.items]));
  // A resource already listed (by its own association) outside Meforshim is never listed again as an extra commentary card.
  const placedElsewhere = new Set<string>();
  for (const [role, items] of byRole) if (role !== "commentary") for (const i of items) placedElsewhere.add(i.resource.id);
  const taken = new Set<string>(placedElsewhere);
  const structured: SectionEntry[] = [];
  for (const m of args.mefarshim) {
    if (taken.has(m.resource.id)) continue;
    taken.add(m.resource.id);
    structured.push({ item: { resource: m.resource, association: m.association, relevance: "related" as Relevance }, kicker: m.commentator, covers: args.covers(m), relation: args.relation(m) });
  }
  const independent: SectionEntry[] = [];
  for (const i of args.commentaries.flatMap((c) => args.order(c.items))) {
    if (taken.has(i.resource.id)) continue;
    taken.add(i.resource.id);
    independent.push({ item: i });
  }
  return ROLES.map((role): PageSection => {
    const items = byRole.get(role) ?? [];
    if (role !== "commentary") return { role, items, entries: (role === "targum" ? args.order(items) : items).map((item) => ({ item })) };
    const rest: SectionEntry[] = [];
    for (const i of args.order(items)) {
      if (taken.has(i.resource.id)) continue;
      taken.add(i.resource.id);
      rest.push({ item: i });
    }
    return { role, items, entries: [...structured, ...independent, ...rest] };
  }).filter((x) => x.entries.length > 0 || (x.role === "main" && args.directLink === true));
}
