// TL-UX-10: the role of a card on a Sefer page: Main Text, Meforshim, Targumim or Additional Learning.
//
// A role belongs to the ASSOCIATION (this resource, for this work), never to the resource as a whole, because one
// resource can serve different purposes depending on the Sefer being viewed (a Rashi on Chumash page can be Meforshim for
// Bereishis and Additional Learning for another work). Roles are read from an explicit association role when present
// (the sidecar roles.json today, the catalogue itself after ChatGPT's re-binding) and otherwise derived, conservatively,
// from the relationship and format. Nothing is ever guessed up: unknown always falls to Additional Learning, never Main
// Text or Meforshim. A role changes only where a card is listed; relevance (Exact / Partial / Related) and every count are untouched.

import type { Association, Projection, Resource } from "./types";

export type Role = "main" | "commentary" | "targum" | "additional";
export const ROLES: readonly Role[] = ["main", "commentary", "targum", "additional"];

/** Section order on the page, and the copy key of each approved heading. */
export const ROLE_HEADING: Record<Role, string> = { main: "secMain", commentary: "secMef", targum: "secTar", additional: "secAdd" };

const MAIN_RELATIONSHIPS: ReadonlySet<string> = new Set(["work_landing", "text_reference", "text_selection", "scoped_collection", "named_work_index"]);

export const isRole = (v: unknown): v is Role => typeof v === "string" && (ROLES as readonly string[]).includes(v);

/** Role of one association of one resource. Explicit role wins; otherwise a conservative default. */
export function roleOf(resource: Pick<Resource, "format">, association: Pick<Association, "relationship" | "commentary" | "role">): Role {
  if (isRole(association.role)) return association.role;
  if (association.commentary) return "commentary";
  if (resource.format === "text" && MAIN_RELATIONSHIPS.has(association.relationship)) return "main";
  return "additional";
}

/** Key of an association in the roles table: resource id and the work it is associated with. */
export const roleKey = (resourceId: string, workId: string): string => `${resourceId}|${workId}`;

export interface RolesFile {
  roles: Record<string, Role>;
}

/**
 * Problems with a roles table against a projection (empty = valid). Every key must name a real association; a commentary
 * or Targum role needs a related_material association or a structured commentary link; Main Text can never be given to a
 * structured commentary link. One problem refuses the whole table (the loader fails closed).
 */
export function validateRoles(p: Pick<Projection, "resources">, file: unknown): string[] {
  const errors: string[] = [];
  const roles = (file as RolesFile | null)?.roles;
  if (!roles || typeof roles !== "object" || Array.isArray(roles)) return ["roles file must be {\"roles\": {key: role}}"];
  const byKey = new Map<string, Association>();
  for (const r of p.resources) for (const a of r.associations) byKey.set(roleKey(r.id, a.workId), a);
  for (const [key, role] of Object.entries(roles)) {
    const a = Object.hasOwn(roles, key) ? byKey.get(key) : undefined;
    if (!/^[A-Za-z0-9-]{1,40}\|[A-Za-z0-9-]{1,40}$/.test(key)) errors.push(`roles: malformed key ${key.slice(0, 40)}`);
    else if (!a) errors.push(`roles: ${key} is not an association in the catalogue`);
    else if (!isRole(role)) errors.push(`roles: ${key} has an invalid role`);
    else if ((role === "commentary" || role === "targum") && a.relationship !== "related_material" && !a.commentary) errors.push(`roles: ${key} cannot be ${role}`);
    else if (role === "main" && a.commentary) errors.push(`roles: ${key} is a structured commentary link and cannot be Main Text`);
  }
  return errors;
}

/** Returns the projection with each association's role filled in from the table (an association that already has a role keeps it). Pure; the input is not mutated. */
export function applyRoles(p: Projection, file: RolesFile): Projection {
  const roles = file.roles;
  return {
    ...p,
    resources: p.resources.map((r) => ({
      ...r,
      associations: r.associations.map((a) => {
        const k = roleKey(r.id, a.workId);
        return a.role === undefined && Object.hasOwn(roles, k) ? { ...a, role: roles[k] } : a;
      }),
    })),
  };
}

/** Split items into the four role sections, keeping each list's order, with empty sections omitted. Every item lands in exactly one section. */
export function splitByRole<T extends { resource: Pick<Resource, "format">; association: Pick<Association, "relationship" | "commentary" | "role"> }>(
  items: readonly T[],
): { role: Role; items: T[] }[] {
  return ROLES.map((role) => ({ role, items: items.filter((i) => roleOf(i.resource, i.association) === role) })).filter((s) => s.items.length > 0);
}
