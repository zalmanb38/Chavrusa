// Private learning compatibility: the answer shape, and the deterministic two-direction scorer.
//
// PROPOSAL CODE, offline only: nothing imports this yet and no migration exists. Pure functions, no I/O, no imports, so it can run on
// the server inside the Suggested page and be tested on its own. The only thing that ever leaves the server is a Tier per
// candidate per subject, never an answer and never a reason (see docs/compat/PROPOSAL.md).

/** What a member can say about one dimension. `own` may be empty (skipped). */
export interface DimAnswer {
  own: string[];
  /** What they want in a chavrusa; absent or "any" means no preference. */
  want?: string;
  /** "Matters a lot". Without it the dimension weighs 1, with it 2. */
  important?: boolean;
}
/** Per-subject extras: preferred approaches and sources (Meforshim), plus optional overrides of the general dimensions. */
export interface SubjectAnswer {
  approach?: string[];
  /** Canonical Mefaresh slugs (shared with the Library), plus "main_only". */
  sources?: string[];
  overrides?: Record<string, DimAnswer>;
}
export interface CompatAnswers {
  v: 1;
  general: Record<string, DimAnswer>;
  subjects: Record<string, SubjectAnswer>;
  /** Improve / offer pairs (section F). */
  improve?: string[];
  offer?: string[];
}
/** Existing profile fact reused for the experience preference. */
export type Level = "beginner" | "intermediate" | "advanced" | null;
export interface Side { answers: CompatAnswers | null; level: Level }

export type Tier = "strong" | "good" | "neutral" | "tension";
/** Tiers a member may ever see: only the positive ones. Tension and neutral are ranking-only and render nothing. */
export const VISIBLE_TIERS: readonly Tier[] = ["strong", "good"];
/** Bounded ranking nudge added to the existing fit ratio (0..1). Too small to override a real availability/language gap. */
export const BONUS: Record<Tier, number> = { strong: 0.1, good: 0.05, neutral: 0, tension: -0.05 };

// ── dimension tables ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const ROLE_COMPLEMENT: Record<string, string[]> = { read_aloud: ["listen"], listen: ["read_aloud"], explain: ["ask"], ask: ["explain"] };
export const ORDER: Record<string, string[]> = {
  pace: ["slow", "moderate", "fast"],
  depth: ["girsa", "pshat", "detailed", "iyun"], // "practical" and "flexible" sit off the axis
  atmosphere: ["focused", "mostly_learning", "balanced", "friendship"],
};
const FLEX = new Set(["flexible"]);
const LEVELS = ["beginner", "intermediate", "advanced"];

type Item = { dim: string; s: number; w: 1 | 2 };
const w = (a: DimAnswer | undefined): 1 | 2 => (a?.important ? 2 : 1);
const real = (xs: string[] | undefined): string[] => (xs ?? []).filter((x) => !FLEX.has(x));
const hit = (a: string[], b: string[]): boolean => a.some((x) => b.includes(x));

/** How well B satisfies what A asked for on one dimension. null = not assessable (no ask, no answer, or flexible): never a penalty. */
function satisfy(dim: string, a: DimAnswer | undefined, b: DimAnswer | undefined): number | null {
  if (!a || !a.want || a.want === "any") return null;
  const bo = real(b?.own);
  if (bo.length === 0) return null;
  const ao = real(a.own);
  if (dim === "role") {
    if (ao.length === 0) return null;
    if (a.want === "same") return hit(ao, bo) ? 1 : bo.includes("take_turns") ? 0.5 : 0;
    if (a.want === "complement") {
      const comp = ao.flatMap((x) => ROLE_COMPLEMENT[x] ?? []);
      if (hit(comp, bo)) return 1;
      return bo.includes("take_turns") ? 0.5 : 0;
    }
    return null;
  }
  const axis = ORDER[dim];
  if (axis) {
    const idx = (xs: string[]) => xs.map((x) => axis.indexOf(x)).filter((i) => i >= 0);
    const ai = idx(ao), bi = idx(bo);
    if (ai.length === 0 || bi.length === 0) return a.want === "same" && hit(ao, bo) ? 1 : null; // off-axis ("practical"): same only
    const x = Math.min(...ai), y = Math.min(...bi);
    const d = y - x;
    if (a.want === "same") return d === 0 ? 1 : Math.abs(d) === 1 ? 0.5 : 0;
    const up = a.want === "deeper" || a.want === "faster" || a.want === "more_social";
    const down = a.want === "lighter" || a.want === "slower" || a.want === "more_focused";
    if (up) return d > 0 ? 1 : d === 0 ? 0.5 : 0;
    if (down) return d < 0 ? 1 : d === 0 ? 0.5 : 0;
    return null;
  }
  // multi-select dimensions (method, goals): overlap is enough, we never demand identical sets
  if (a.want === "same") return ao.length === 0 ? null : hit(ao, bo) ? 1 : 0;
  return null;
}

function experience(a: DimAnswer | undefined, al: Level, bl: Level): number | null {
  if (!a?.want || a.want === "any" || !al || !bl) return null;
  const d = LEVELS.indexOf(bl) - LEVELS.indexOf(al);
  if (a.want === "similar") return d === 0 ? 1 : Math.abs(d) === 1 ? 0.5 : 0;
  if (a.want === "more") return d > 0 ? 1 : d === 0 ? 0.5 : 0;
  if (a.want === "less") return d < 0 ? 1 : d === 0 ? 0.5 : 0;
  return null;
}

const effective = (x: CompatAnswers, subject: string, dim: string): DimAnswer | undefined => x.subjects[subject]?.overrides?.[dim] ?? x.general[dim];

/** All assessable items for what A asked of B in one subject. */
function direction(a: Side, b: Side, subject: string): Item[] {
  const A = a.answers, B = b.answers;
  if (!A || !B) return [];
  const items: Item[] = [];
  const push = (dim: string, s: number | null, weight: 1 | 2) => { if (s !== null) items.push({ dim, s, w: weight }); };
  for (const dim of ["role", "pace", "depth", "atmosphere", "method", "goals"]) {
    const ad = effective(A, subject, dim);
    push(dim, satisfy(dim, ad, effective(B, subject, dim)), w(ad));
  }
  push("experience", experience(A.general.experience, a.level, b.level), w(A.general.experience));
  if (A.improve?.length && B.offer?.length) push("ability", hit(A.improve, B.offer) ? 1 : 0, 1);
  // Subject extras are similarity-only and always weight 1, so they can lift a pair but never create tension.
  const as = A.subjects[subject], bs = B.subjects[subject];
  const named = (xs: string[] | undefined) => (xs ?? []).filter((x) => !x.startsWith("other")); // "other ..." names nothing, so never a match
  const sa = named(as?.sources), sb = named(bs?.sources);
  if (sa.length && sb.length) push("sources", hit(sa, sb) ? 1 : 0.25, 1);
  const pa = real(as?.approach), pb = real(bs?.approach);
  if (pa.length && pb.length) push("approach", hit(pa, pb) ? 1 : 0.25, 1);
  return items;
}

const mean = (xs: Item[]): number => xs.reduce((n, i) => n + i.s * i.w, 0) / xs.reduce((n, i) => n + i.w, 0);

/**
 * Tier for the pair within one subject, from both directions. Rules, all deterministic:
 *  - fewer than 2 directions assessable, or fewer than 3 items in all -> neutral (skipped, flexible, too little evidence): no bonus, no penalty
 *  - a "matters a lot" item scored 0 in either direction, or a direction scoring under 0.35 over 2+ items -> tension
 *  - strong: each direction >= 0.8
 *  - good: every available direction >= 0.55
 * Never excludes anyone; only reorders within what the hard rules already allowed.
 */
export function tierFor(viewer: Side, candidate: Side, subject: string): Tier {
  const ab = direction(viewer, candidate, subject);
  const ba = direction(candidate, viewer, subject);
  const dirs = [ab, ba].filter((d) => d.length > 0);
  // Anti-inference floor: a tier says something about the other member's answers, so it needs evidence from BOTH members and at
  // least 3 assessed items. A member who answers one question therefore cannot read one answer off a card.
  if (dirs.length < 2 || dirs[0].length + dirs[1].length < 3) return "neutral";
  if (dirs.some((d) => d.some((i) => i.w === 2 && i.s === 0) || (d.length >= 2 && mean(d) < 0.35))) return "tension";
  const scores = dirs.map(mean);
  const total = dirs.reduce((n, d) => n + d.length, 0);
  if (dirs.length === 2 && Math.min(...scores) >= 0.8 && total >= 3) return "strong";
  if (Math.min(...scores) >= 0.55) return "good";
  return "neutral";
}
