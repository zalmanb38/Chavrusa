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

/**
 * Role of one association of one resource, as listed on the page of `viewedWorkId`. Explicit role wins; otherwise a conservative default.
 * A commentary work's own page lists its text as Main Text (Rambam's Pirush Hamishnayos on its own Sefer page), while the same
 * structured commentary link is Meforshim in its base work's context (the Mishnah tractate page, which builds those cards itself).
 */
export function roleOf(resource: Pick<Resource, "format">, association: Pick<Association, "relationship" | "commentary" | "role"> & { workId?: string }, viewedWorkId?: string): Role {
  if (isRole(association.role)) return association.role;
  if (association.commentary) {
    const own = viewedWorkId !== undefined && association.workId === viewedWorkId && association.commentary.baseWorkId !== association.workId;
    return own ? "main" : "commentary";
  }
  if (resource.format === "text" && MAIN_RELATIONSHIPS.has(association.relationship)) return "main";
  return "additional";
}

/** Key of an association in the roles table: resource id and the work it is associated with. */
export const roleKey = (resourceId: string, workId: string): string => `${resourceId}|${workId}`;

export interface RolesFile {
  roles: Record<string, Role>;
}

function roleProblem(byKey: ReadonlyMap<string, Association>, key: string, role: unknown): string | null {
  const a = byKey.get(key);
  if (!/^[A-Za-z0-9-]{1,40}\|[A-Za-z0-9-]{1,40}$/.test(key)) return `roles: malformed key ${key.slice(0, 40)}`;
  if (!a) return `roles: ${key} is not an association in the catalogue`;
  if (!isRole(role)) return `roles: ${key} has an invalid role`;
  if ((role === "commentary" || role === "targum") && a.relationship !== "related_material" && !a.commentary) return `roles: ${key} cannot be ${role}`;
  if (role === "main" && a.commentary && a.commentary.baseWorkId === a.workId) return `roles: ${key} explains its own work and cannot be Main Text`;
  return null;
}

function associationsByKey(p: Pick<Projection, "resources">): Map<string, Association> {
  const byKey = new Map<string, Association>();
  for (const r of p.resources) for (const a of r.associations) byKey.set(roleKey(r.id, a.workId), a);
  return byKey;
}

/**
 * Problems with a roles table against a projection (empty = valid). Every key must name a real association (exactly one: an ambiguous
 * duplicate pair is refused); a commentary or Targum role needs a related_material association or a structured commentary link; Main
 * Text can never be given to an association that explains its own work. One problem means the table is not shippable.
 */
export function validateRoles(p: Pick<Projection, "resources">, file: unknown): string[] {
  const roles = (file as RolesFile | null)?.roles;
  if (!roles || typeof roles !== "object" || Array.isArray(roles)) return ["roles file must be {\"roles\": {key: role}}"];
  const byKey = associationsByKey(p);
  const dup = new Set(duplicateAssociationKeys(p));
  const errors: string[] = [];
  for (const [key, role] of Object.entries(roles)) {
    const e = roleProblem(byKey, key, role) ?? (dup.has(key) ? `roles: ${key} is ambiguous (duplicate association)` : null);
    if (e) errors.push(e);
  }
  return errors;
}

/** Pairs (resource, work) that occur more than once: a role key would be ambiguous for them, so the catalogue must not contain any. */
export function duplicateAssociationKeys(p: Pick<Projection, "resources">): string[] {
  const seen = new Set<string>(), dup = new Set<string>();
  for (const r of p.resources) for (const a of r.associations) {
    const k = roleKey(r.id, a.workId);
    if (seen.has(k)) dup.add(k);
    seen.add(k);
  }
  return [...dup];
}

/**
 * Roles the loader may use, judged against the FULL projection (before individual withdrawals), so withdrawing one resource can never
 * invalidate the table. A key whose resource is withdrawn is expected and silently dropped; any other problem drops that key and is
 * returned, never thrown: a faulty sidecar degrades to the derived defaults and never takes the Library down. Release tests refuse a
 * shipped table with any problem (validateRoles must be empty), so this is a last line of defence, not a normal path.
 */
export function usableRoles(full: Pick<Projection, "resources">, withdrawn: ReadonlySet<string>, file: unknown): { roles: Record<string, Role>; problems: string[] } {
  const raw = (file as RolesFile | null)?.roles;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { roles: {}, problems: ["roles file must be {\"roles\": {key: role}}"] };
  const problems: string[] = [];
  const roles: Record<string, Role> = {};
  const byKey = associationsByKey(full);
  const dup = new Set(duplicateAssociationKeys(full));
  for (const [key, role] of Object.entries(raw)) {
    if (withdrawn.has(key.split("|")[0])) continue;
    const e = roleProblem(byKey, key, role) ?? (dup.has(key) ? `roles: ${key} is ambiguous (duplicate association)` : null);
    if (e) problems.push(e);
    else roles[key] = role as Role;
  }
  return { roles, problems };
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
export function splitByRole<T extends { resource: Pick<Resource, "format">; association: Pick<Association, "relationship" | "commentary" | "role"> & { workId?: string } }>(
  items: readonly T[],
  viewedWorkId?: string,
): { role: Role; items: T[] }[] {
  return ROLES.map((role) => ({ role, items: items.filter((i) => roleOf(i.resource, i.association, viewedWorkId) === role) })).filter((s) => s.items.length > 0);
}
