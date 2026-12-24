// Fail-closed validation of a public projection.
//
// Run at build time by the projection script and in the tests. Anything that
// does not check out is an error, and the caller must refuse to publish the
// projection. There is deliberately no "warning" level.

import type { Projection, Resource } from "./types";

const RELATIONSHIPS = new Set([
  "text_reference", "lesson_on_reference", "text_selection", "related_series",
  "related_material", "related_or_scoped_only", "scoped_collection",
  "work_landing", "collection_only", "named_work_index", "named_sicha_study_page",
  "starter_audiobook", "dynamic_schedule", "secondary_index", "provider_index",
  "bibliographic_record", "discovery",
]);
const FORMATS = new Set(["text", "audio", "video", "media", "mixed", "catalogue"]);
const REF_SPECIFIC = new Set(["text_reference", "lesson_on_reference", "text_selection"]);

/** Keys that must never appear: private research or approval material. */
const FORBIDDEN_KEYS = [
  "scope_limit", "evidence_status_from_v0_7", "source_catalogue_destination",
  "editorial_status", "approval", "reviewer", "notes", "research_work_ids_not_approved_for_item_coverage",
];

function hasForbiddenKey(value: unknown, path = "", out: string[] = []): string[] {
  if (Array.isArray(value)) {
    value.forEach((v, i) => hasForbiddenKey(v, `${path}[${i}]`, out));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.includes(k)) out.push(`${path}.${k}`);
      hasForbiddenKey(v, `${path}.${k}`, out);
    }
  }
  return out;
}

/** Stable text for a value: object keys sorted, so equal content is equal text. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

/** cyrb53: a fast non-cryptographic hash. It detects change; it is not a secret. */
function hash53(text: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/**
 * What a release approval is bound to: the destination, the display fields and
 * every work, reference, edition and scope mapping of one resource. If any of
 * them changes (a replaced URL, a widened scope, a new edition), the binding no
 * longer matches and the release is refused until it is approved afresh.
 */
/** Order-independent digest of plain data: how an approval is tied to exactly what was reviewed. */
export function stableHash(v: unknown): string {
  return hash53(stable(v));
}

export function bindingOf(r: Resource): string {
  return hash53(stable({ url: r.url, title: r.title, provider: r.provider, format: r.format, language: r.language, languages: r.languages ?? null, associations: r.associations }));
}

/** One address, however it is spelled: host case and a leading www, beta or m, percent-encoding, trailing slash, fragment, tracking parameters and query order never make a second resource. Nor do the descriptive words after a Chabad.org article number. */
export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.toLowerCase().replace(/^(?:www|beta|m)\./, "");
    let path = u.pathname;
    try { path = decodeURIComponent(path); } catch { /* keep as written */ }
    path = path.replace(/\/+$/, "");
    const article = host === "chabad.org" ? /\/aid\/(\d+)(?:\/|$)/.exec(path) : null;
    if (article) path = `/aid/${article[1]}`;
    const keep = [...u.searchParams.entries()].filter(([k]) => !/^utm_/i.test(k) && !["fbclid", "gclid", "si", "uo", "feature"].includes(k.toLowerCase()));
    keep.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `${host}${path}${keep.length ? "?" + keep.map(([k, v]) => `${k}=${v}`).join("&") : ""}`;
  } catch {
    return raw;
  }
}

export function isSafeHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password && u.hostname.includes(".");
  } catch {
    return false;
  }
}

export function validateProjection(
  p: Projection,
  options: {
    approvedIds?: ReadonlySet<string>;
    heldIds?: ReadonlySet<string>;
    /** Withdrawn IDs: refused if any is still present. */
    withdrawnIds?: ReadonlySet<string>;
    /** Public release: the projection must carry an authorization manifest. */
    requireRelease?: boolean;
  } = {},
): string[] {
  const errors: string[] = [];
  if (p.schema !== "chavrusa-library-projection-1") errors.push("schema: unexpected value");
  if (!Array.isArray(p.works) || !Array.isArray(p.resources)) {
    return [...errors, "works/resources must be arrays"];
  }
  if (options.requireRelease) {
    const r = p.release;
    if (!r || !r.manifestId || !r.authorizedBy || !r.authorizedOn) {
      errors.push("public release: missing release manifest");
    }
  }
  if (options.requireRelease && p.release?.bindings) {
    const b = p.release.bindings;
    for (const r of p.resources) {
      if (b[r.id] === undefined) errors.push(`resource ${r.id}: not approved in the release manifest`);
      else if (b[r.id] !== bindingOf(r)) errors.push(`resource ${r.id}: changed since release approval (URL, title or mapping)`);
    }
    const ids = new Set(p.resources.map((r) => r.id));
    // A deliberately withdrawn resource stays in the manifest (it was approved) and is simply absent from the projection: that is the
    // point of a withdrawal and must never take the whole Library down. Any other manifest entry without a resource still refuses.
    for (const id of Object.keys(b)) if (!ids.has(id) && !options.withdrawnIds?.has(id)) errors.push(`release manifest lists ${id}, which is not in the projection`);
  } else if (options.requireRelease) {
    errors.push("public release: manifest carries no resource bindings");
  }
  const resourceIds = new Set(p.resources.map((r) => r.id));
  const pathwayIds = new Set<string>();
  if (p.shelf) {
    if (new Set(p.shelf).size !== p.shelf.length) errors.push("shelf lists a work twice");
    if (p.shelf.length > 12) errors.push("shelf is too long");
    for (const id of p.shelf) if (!p.works.some((w) => w.id === id)) errors.push(`shelf names an unknown work: ${id}`);
  }
  for (const pw of p.pathways ?? []) {
    if (!pw.id || !pw.title || !/^[A-Za-z0-9-]{1,40}$/.test(pw.id)) errors.push("pathway: missing or unsafe id, or missing title");
    if (pathwayIds.has(pw.id)) errors.push(`pathway ${pw.id}: duplicate id`);
    pathwayIds.add(pw.id);
    if (!Array.isArray(pw.steps) || pw.steps.length < 2 || pw.steps.length > 30) errors.push(`pathway ${pw.id}: needs 2 to 30 steps`);
    const short = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max;
    if (pw.level !== undefined && !short(pw.level, 60)) errors.push(`pathway ${pw.id}: invalid level`);
    if (pw.objective !== undefined && !short(pw.objective, 600)) errors.push(`pathway ${pw.id}: invalid objective`);
    if (pw.coverageLimit !== undefined && !short(pw.coverageLimit, 600)) errors.push(`pathway ${pw.id}: invalid coverage limit`);
    if (pw.prerequisites !== undefined && (!Array.isArray(pw.prerequisites) || pw.prerequisites.length > 8 || !pw.prerequisites.every((x) => short(x, 300)))) {
      errors.push(`pathway ${pw.id}: invalid prerequisites`);
    }
    if (pw.minutes !== undefined) {
      const m = Array.isArray(pw.minutes) ? pw.minutes : [pw.minutes];
      // A single value is at least 2 and a range runs upward, so the approved plural sentence is always correct.
      const ok = m.length >= 1 && m.length <= 2 && m.every((x) => Number.isInteger(x) && x >= 1 && x <= 600) && (m.length === 1 ? m[0] >= 2 : m[0] < m[1]);
      if (!ok) errors.push(`pathway ${pw.id}: invalid duration`);
    }
    let requiredTotal = 0;
    (pw.steps ?? []).forEach((st, i) => {
      const where = `pathway ${pw.id} step ${i + 1}`;
      const req = st.required, opt = st.optional;
      if (!Array.isArray(req) || !Array.isArray(opt) || req.length > 6 || opt.length > 6) return void errors.push(`${where}: needs required and optional lists of at most 6`);
      // The same resource may serve different steps, but never twice within one step.
      const inStep = [...req, ...opt];
      if (new Set(inStep).size !== inStep.length) errors.push(`${where}: duplicate resource within the step`);
      for (const id of inStep) if (!resourceIds.has(id)) errors.push(`${where}: unknown resource ${id}`);
      requiredTotal += req.length;
      if (st.kind !== undefined && !/^[a-z][a-z0-9-]{0,29}$/.test(st.kind)) errors.push(`${where}: invalid kind`);
      if (st.activity !== undefined && !short(st.activity, 600)) errors.push(`${where}: invalid activity`);
      // A discussion, reflection or review step may have no resources, but then it must say what to do.
      if (inStep.length === 0 && !short(st.activity, 600)) errors.push(`${where}: a step without resources needs an activity`);
    });
    if (requiredTotal === 0) errors.push(`pathway ${pw.id}: needs at least one required resource`);
  }
  for (const f of hasForbiddenKey(p)) errors.push(`private field in public data: ${f}`);

  const workIds = new Set<string>();
  for (const w of p.works) {
    if (!w.id) errors.push("work without id");
    if (workIds.has(w.id)) errors.push(`duplicate work ${w.id}`);
    workIds.add(w.id);
    if (!w.title) errors.push(`work ${w.id}: missing title`);
  }
  for (const w of p.works) {
    const b = w.bounds;
    if (b) {
      const okInt = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 1000;
      if (b.lastDaf !== undefined && (!okInt(b.lastDaf) || (b.lastDaf as number) < 2)) errors.push(`work ${w.id}: invalid bounds`);
      if (b.lastAmud !== undefined && b.lastAmud !== "a" && b.lastAmud !== "b") errors.push(`work ${w.id}: invalid bounds`);
      if (b.lastChapter !== undefined && !okInt(b.lastChapter)) errors.push(`work ${w.id}: invalid bounds`);
      if (b.firstDaf !== undefined && (!okInt(b.firstDaf) || (b.firstDaf as number) < 2)) errors.push(`work ${w.id}: invalid bounds`);
      if (b.firstAmud !== undefined && b.firstAmud !== "a" && b.firstAmud !== "b") errors.push(`work ${w.id}: invalid bounds`);
      if ((b.firstDaf !== undefined || b.lastDaf !== undefined) && w.scheme !== "bavli") errors.push(`work ${w.id}: daf bounds on a non-daf work`);
      if (b.firstDaf !== undefined && b.lastDaf !== undefined && b.firstDaf * 2 + (b.firstAmud === "b" ? 1 : 0) > b.lastDaf * 2 + (b.lastAmud === "b" ? 1 : 0)) errors.push(`work ${w.id}: bounds start after they end`);
      if (b.lastChapter !== undefined && w.scheme !== "numeric") errors.push(`work ${w.id}: chapter bounds on a non-numeric work`);
    }
    if (w.parentWorkId !== undefined) {
      if (w.parentWorkId === w.id || !p.works.some((x) => x.id === w.parentWorkId)) errors.push(`work ${w.id}: invalid parent`);
      else {
        const seenUp = new Set([w.id]);
        for (let cur = p.works.find((x) => x.id === w.parentWorkId); cur; cur = cur.parentWorkId ? p.works.find((x) => x.id === cur!.parentWorkId) : undefined) {
          if (seenUp.has(cur.id)) { errors.push(`work ${w.id}: parent cycle`); break; }
          seenUp.add(cur.id);
        }
      }
    }
    if (w.subunits !== undefined && (w.subunits !== "portion" || w.scheme !== "numeric")) errors.push(`work ${w.id}: invalid subunits`);
    if (w.sections && (w.scheme !== "numeric" || new Set(w.sections).size !== w.sections.length || w.sections.length < 1)) {
      errors.push(`work ${w.id}: invalid sections`);
    }
    if (w.commentaryOn && !workIds.has(w.commentaryOn.workId)) {
      errors.push(`work ${w.id}: commentaryOn ${w.commentaryOn.workId} is not a work`);
    }
    if (w.commentaryOn?.workId === w.id) errors.push(`work ${w.id}: comments on itself`);
  }

  const resIds = new Set<string>();
  const urlOwner = new Map<string, string>();
  for (const r of p.resources) {
    if (resIds.has(r.id)) errors.push(`duplicate resource ${r.id}`);
    resIds.add(r.id);
    const canon = canonicalUrl(r.url);
    const seenAt = urlOwner.get(canon);
    if (seenAt) errors.push(`resource ${r.id}: same address as ${seenAt}`);
    else urlOwner.set(canon, r.id);
    if (options.approvedIds && !options.approvedIds.has(r.id)) {
      errors.push(`resource ${r.id}: not in the approval register`);
    }
    if (options.heldIds?.has(r.id)) errors.push(`resource ${r.id}: is on hold`);
    if (options.withdrawnIds?.has(r.id)) errors.push(`resource ${r.id}: was withdrawn`);
    if (!isSafeHttpsUrl(r.url)) errors.push(`resource ${r.id}: destination is not a safe https URL`);
    if (!r.title) errors.push(`resource ${r.id}: missing title`);
    if (!FORMATS.has(r.format)) errors.push(`resource ${r.id}: unknown format ${r.format}`);
    if (r.associations.length === 0 && r.standalone !== "discovery") {
      errors.push(`resource ${r.id}: no work association`);
    }
    if (r.standalone && r.associations.length > 0) {
      errors.push(`resource ${r.id}: standalone but has work associations`);
    }
    if (r.languages !== undefined) {
      const okLang = Array.isArray(r.languages) && r.languages.length >= 1 && r.languages.length <= 5 && new Set(r.languages).size === r.languages.length && r.languages.every((c) => /^[a-z]{2}$/.test(c));
      if (!okLang) errors.push(`resource ${r.id}: invalid language set`);
    }
    for (const a of r.associations) {
      if (a.commentary) {
        const c = a.commentary, base = p.works.find((w) => w.id === c.baseWorkId);
        const where = `resource ${r.id}: commentary link`;
        if (!base) errors.push(`${where} to unknown base work ${c.baseWorkId}`);
        if (!c.commentator || c.commentator.length > 80) errors.push(`${where} needs a commentator name`);
        if (!c.baseScope || (c.baseScope.scheme as string) === "unparsed" || (base && base.scheme !== c.baseScope.scheme)) {
          errors.push(`${where} needs a structured base reference in the base work's scheme`);
        }
        if (c.baseWorkId === a.workId && a.scope && a.scope.scheme !== "unparsed") errors.push(`${where}: own scope must not restate the base scope`);
        if (c.evidenceUrl !== undefined && !isSafeHttpsUrl(c.evidenceUrl)) errors.push(`${where}: evidence is not a safe https URL`);
      }
      if (!workIds.has(a.workId)) errors.push(`resource ${r.id}: unknown work ${a.workId}`);
      if (!RELATIONSHIPS.has(a.relationship)) {
        errors.push(`resource ${r.id}: unknown relationship ${a.relationship}`);
      }
      if (a.scope && a.scope.scheme !== "unparsed" && !REF_SPECIFIC.has(a.relationship)) {
        errors.push(`resource ${r.id}: structured scope on a ${a.relationship} association`);
      }
    }
  }
  return errors;
}
