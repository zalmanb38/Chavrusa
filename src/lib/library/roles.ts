// What a resource is on one Sefer's page: Main Text, Meforshim (commentary),
// Targumim or Additional Learning. Decided per association, so context
// matters: Rambam's Pirush Hamishnayos is commentary on a Mishnah page and
// primary text on its own Sefer page.
//
// Only a stored, verified `role` ever places something under Meforshim or
// Targumim (or a structured commentary link). Everything else is derived from
// the relationship and format, and anything uncertain lands in Additional
// Learning, never in Meforshim.

import type { Association, AssociationRole, Resource } from "./types";

export const ROLE_ORDER: readonly AssociationRole[] = ["main", "commentary", "targum", "additional"];

/** Copy key of each section heading (approved wording lives in draft-copy.json). */
export const ROLE_HEADING: Record<AssociationRole, string> = {
  main: "secMain",
  commentary: "secMef",
  targum: "secTar",
  additional: "secAdd",
};

/** Relationships that are the text itself when the resource is written text. */
const TEXT_ITSELF: ReadonlySet<string> = new Set(["work_landing", "text_reference", "text_selection", "scoped_collection", "named_work_index"]);

export function roleOf(resource: Pick<Resource, "format">, association: Association): AssociationRole {
  if (association.role) return association.role;
  if (association.commentary) return "commentary";
  if (association.relationship === "work_landing") return "main";
  if (resource.format === "text" && TEXT_ITSELF.has(association.relationship)) return "main";
  return "additional";
}

/** Partition in section order. Every item lands in exactly one section; empty sections are omitted. */
export function splitByRole<T extends { resource: Pick<Resource, "format">; association: Association }>(
  items: readonly T[],
): { role: AssociationRole; items: T[] }[] {
  return ROLE_ORDER.map((role) => ({ role, items: items.filter((i) => roleOf(i.resource, i.association) === role) })).filter((s) => s.items.length > 0);
}
