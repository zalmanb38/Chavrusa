import { DIMS, SECTIONS, SKILLS } from "./options";
import type { CompatAnswers, DimAnswer } from "./model";

const MAX_BYTES = 8000;
const pick = (xs: unknown, allowed: readonly string[], max = 20): string[] | null => {
  if (!Array.isArray(xs) || xs.length > max) return null;
  const out: string[] = [];
  for (const x of xs) {
    if (typeof x !== "string" || !allowed.includes(x)) return null;
    if (!out.includes(x)) out.push(x);
  }
  return out;
};
function dim(key: string, raw: unknown): DimAnswer | null {
  const spec = Object.hasOwn(DIMS, key) ? DIMS[key] : undefined;
  if (!spec || typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const own = pick(r.own ?? [], spec.own);
  if (!own || (!spec.multi && own.length > 1)) return null;
  const out: DimAnswer = { own };
  if (r.want !== undefined) {
    if (typeof r.want !== "string" || !spec.wants.includes(r.want)) return null;
    if (r.want !== "any") out.want = r.want;
  }
  if (r.important === true && out.want) out.important = true;
  return out.own.length || out.want ? out : ({ own: [] } as DimAnswer);
}
/** Strict validation of what a member sends: closed vocabulary only, no free text anywhere, size capped. Returns a clean copy. */
export function validateAnswers(input: unknown): { ok: true; value: CompatAnswers } | { ok: false } {
  const bad = { ok: false } as const;
  if (typeof input !== "object" || input === null || Array.isArray(input)) return bad;
  const r = input as Record<string, unknown>;
  const general: Record<string, DimAnswer> = {};
  const g = (r.general ?? {}) as Record<string, unknown>;
  if (typeof g !== "object" || g === null || Array.isArray(g)) return bad;
  for (const [k, v] of Object.entries(g)) { const d = dim(k, v); if (!d) return bad; if (d.own.length || d.want) general[k] = d; }
  const subjects: CompatAnswers["subjects"] = {};
  const s = (r.subjects ?? {}) as Record<string, unknown>;
  if (typeof s !== "object" || s === null || Array.isArray(s)) return bad;
  for (const [k, v] of Object.entries(s)) {
    const spec = Object.hasOwn(SECTIONS, k) ? SECTIONS[k] : undefined;
    if (!spec || typeof v !== "object" || v === null || Array.isArray(v)) return bad;
    const sv = v as Record<string, unknown>;
    const approach = pick(sv.approach ?? [], spec.approach), sources = pick(sv.sources ?? [], spec.sources);
    if (!approach || !sources) return bad;
    const overrides: Record<string, DimAnswer> = {};
    const ov = (sv.overrides ?? {}) as Record<string, unknown>;
    if (typeof ov !== "object" || ov === null || Array.isArray(ov)) return bad;
    for (const [dk, dv] of Object.entries(ov)) { if (dk === "experience") return bad; const d = dim(dk, dv); if (!d) return bad; if (d.own.length || d.want) overrides[dk] = d; }
    if (approach.length || sources.length || Object.keys(overrides).length) subjects[k] = { approach, sources, overrides };
  }
  const improve = pick(r.improve ?? [], SKILLS), offer = pick(r.offer ?? [], SKILLS);
  if (!improve || !offer) return bad;
  const value: CompatAnswers = { v: 1, general, subjects, ...(improve.length ? { improve } : {}), ...(offer.length ? { offer } : {}) };
  if (JSON.stringify(value).length > MAX_BYTES) return bad;
  return { ok: true, value };
}
