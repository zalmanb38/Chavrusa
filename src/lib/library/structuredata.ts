// Proposed reference structures stay OFF until the release owner approves them, work by work, by name and digest. Their section
// names are new visible wording, so merging the code must not switch them on. With no approval the live tables are returned as is.

import { validStructure, type StructureEntry } from "./referencelinks";
import { stableHash } from "./validate";

export interface SectionLabel {
  he: string;
  latin: string;
}

/** Headings a proposal files its parts under (Mishneh Torah: the Sefarim), in Torah order. */
export interface SectionGroup extends SectionLabel {
  key: string;
  sections: string[];
}

interface Sectioned {
  kind: string;
  sections?: Record<string, unknown>;
}

interface Table {
  works: Record<string, unknown>;
}

interface Proposal {
  sefaria?: unknown;
  chabad?: unknown;
  labels: Record<string, SectionLabel>;
  groups?: SectionGroup[];
}

export function proposalDigest(proposal: unknown): string {
  return stableHash(proposal);
}

/** Two sectioned entries of one work are joined; a proposal never replaces or edits a live entry. */
function joined(live: unknown, added: unknown): unknown {
  if (!live) return added;
  const a = live as Sectioned, b = added as Sectioned;
  if (a.kind !== "sections" || b.kind !== "sections") return live;
  return { ...a, sections: { ...b.sections, ...a.sections } };
}

export function activeStructures<S extends Table, C extends Table>(structures: S, chabad: C, proposed: unknown, approvals: unknown) {
  const out = { structures: { ...structures, works: { ...structures.works } }, chabad: { ...chabad, works: { ...chabad.works } }, labels: {} as Record<string, SectionLabel>, groups: {} as Record<string, SectionGroup[]> };
  const p = proposed as { schema?: string; works?: Record<string, Proposal> } | null;
  const a = approvals as { schema?: string; approved?: { work?: string; digest?: string; approvedBy?: string; approvedOn?: string }[] } | null;
  if (p?.schema !== "chavrusa-library-proposed-structures-1" || !p.works || a?.schema !== "chavrusa-library-structure-approvals-1" || !Array.isArray(a.approved)) return out;
  for (const x of a.approved) {
    if (!x?.work || !x.approvedBy?.trim() || !x.approvedOn?.trim() || !Object.hasOwn(p.works, x.work)) continue;
    const w = p.works[x.work];
    if (proposalDigest(w) !== x.digest) continue;
    if (w.sefaria && validStructure(w.sefaria as StructureEntry)) out.structures.works[x.work] = joined(out.structures.works[x.work], w.sefaria);
    if (w.chabad) out.chabad.works[x.work] = joined(out.chabad.works[x.work], w.chabad);
    Object.assign(out.labels, w.labels);
    if (w.groups) out.groups[x.work] = w.groups;
  }
  return out;
}
