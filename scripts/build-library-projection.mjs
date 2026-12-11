// Builds the PRIVATE library projection from the editorial approval register
// and the pinned research baseline. Output goes to
// src/content/library/private/projection.json, which is git-ignored: the real
// catalogue is never committed or served until a separate release approval.
//
//   node scripts/build-library-projection.mjs <register.json> <baseline-v0_7.json> [out.json]
//
// Only approved listings enter the projection. Held, pending and withdrawn
// records are excluded; the validator then refuses anything that slipped
// through. Language is always null: no language is verified yet, and hints
// in the register are provenance only, never copied here.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { loadLib } from "./library-ts.mjs";

const REF_SPECIFIC = new Set(["text_reference", "lesson_on_reference", "text_selection"]);

/** Free-text register reference to a structured scope, or null if unsure. */
/** Owner-approved English display spellings for work titles (resource titles are never changed). */
export function displayTitle(title) {
  return title.replace(/\bBerachos\b/g, "Brachos");
}

export function scopeFromRegister(workScheme, text) {
  if (!text) return null;
  const t = String(text).replace(/\s+/g, " ").trim();

  if (workScheme === "bavli") {
    // "Berakhot 2a" / "Chullin 108a–109a, part 1 only" / "Berakhot, daf 2 (amud not fixed)"
    let m = t.match(/(?:^|[ ,])(\d{1,3})([ab])\s*[–-]\s*(\d{1,3})([ab])\b/);
    if (m) {
      return { scheme: "bavli", from: { daf: +m[1], amud: m[2] }, to: { daf: +m[3], amud: m[4] } };
    }
    m = t.match(/(?:^|[ ,])(\d{1,3})([ab])\b/);
    if (m) {
      return { scheme: "bavli", from: { daf: +m[1], amud: m[2] }, to: { daf: +m[1], amud: m[2] } };
    }
    m = t.match(/\bdaf (\d{1,3})\b.*amud not fixed/i);
    if (m) {
      return { scheme: "bavli", from: { daf: +m[1], amud: null }, to: { daf: +m[1], amud: null } };
    }
    return null;
  }

  // "Genesis 1", "Genesis 1:1", "Yoreh Deah 87:6–10", "Likutei Amarim 1, portion 1".
  const m = t.match(
    /^[A-Za-z'’ .,]+?\s(\d{1,3})(?::(\d{1,3}))?(?::(\d{1,3}))?(?:\s*[–-]\s*(\d{1,3}))?(?:, portion (\d{1,3}))?(?:, starts during \d+)?$/,
  );
  if (!m) return null;
  const head = [+m[1]];
  if (m[2]) head.push(+m[2]);
  if (m[3]) head.push(+m[3]);
  let from = [...head];
  let to = [...head];
  if (m[4]) to = [...head.slice(0, -1), +m[4]];
  // A daily portion is not a verse or paragraph: it is kept as its own field
  // on a chapter-level scope, never folded into the number list.
  return { scheme: "numeric", from, to, ...(m[5] ? { portion: +m[5] } : {}) };
}

export function buildProjection(register, baseline) {
  const approved = register.approved_listings.filter(
    (l) => l.editorial_status === "approved_for_future_listing",
  );
  const extraWorks = new Map(
    (register.work_index_correction?.new_register_work_records ?? []).map((w) => [w.id, w]),
  );
  const baseWorks = new Map(baseline.work_index.map((w) => [w.id, w]));
  const used = new Set(approved.flatMap((l) => l.work_associations.map((a) => a.work_id)));

  const workScheme = (id) => {
    const w = baseWorks.get(id);
    return w && /daf-optional-amud/.test(w.reference_scheme) ? "bavli" : "numeric";
  };

  const numericWorks = new Set();
  const resources = approved.map((l, i) => {
    const associations = l.work_associations.map((a) => {
      const out = { workId: a.work_id, relationship: a.relationship };
      if (a.reference) out.referenceLabel = a.reference;
      if (a.edition) out.edition = a.edition;
      if (REF_SPECIFIC.has(a.relationship) && a.reference) {
        // "X on Y": a commentary label. Only structured when the association
        // is to the commentary itself; a commentary tied to its base work in
        // the register stays unstructured, so it can never read as exact for
        // the base text. (Mefarshim need their own reviewed relationships.)
        const own = a.reference.match(/^(.+?) on /i);
        const workTitle = (baseWorks.get(a.work_id)?.title ?? a.work_title ?? "").toLowerCase();
        const foreign = own && !workTitle.includes(own[1].toLowerCase().replace(/ on .*/, ""));
        const scope = foreign ? null : scopeFromRegister(workScheme(a.work_id), a.reference);
        if (scope) {
          out.scope = scope;
          if (scope.scheme === "numeric") numericWorks.add(a.work_id);
        } else {
          out.scope = { scheme: "unparsed" };
        }
      }
      return out;
    });
    return {
      id: l.listing_id,
      url: l.destination_url,
      title: l.title,
      provider: l.provider,
      format: l.format,
      language: null,
      associations,
      ...(associations.length === 0 ? { standalone: "discovery" } : {}),
      order: i + 1,
    };
  });

  // Sections: a numeric work whose reviewed labels name two or more different
  // parts (Likutei Amarim, Shaar Hayichud...) numbers each part on its own.
  // The part name is read from the approved reference label, never invented.
  const sectionOf = (label, workTitle) => {
    let t = label.trim();
    if (workTitle) t = t.replace(new RegExp("^" + workTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ",?\\s*", "i"), "");
    const m = t.match(/^(.*?)[,\s]*(?:chapter\b|portion\b|\d)/i);
    const name = (m ? m[1] : "").replace(/[,\s]+$/, "").trim();
    // "on Shulchan Aruch, Yoreh Deah" names the base text of a commentary, not
    // a part of this work.
    return name.length >= 3 && !/^on\s/i.test(name) ? name : null;
  };
  const titleOf = (id) => baseWorks.get(id)?.title ?? extraWorks.get(id)?.title ?? "";
  const sectionsByWork = new Map();
  const extending = new Set();
  for (const r of resources) {
    for (const a of r.associations) {
      if (a.scope?.scheme !== "numeric" || !a.referenceLabel) continue;
      const title = titleOf(a.workId);
      const s = sectionOf(a.referenceLabel, title);
      if (!s) continue;
      // Label extends the work title ("Sifrei Devarim" under "Sifrei"): the
      // approved label itself names the part.
      if (title && a.referenceLabel.toLowerCase().startsWith(title.toLowerCase())) extending.add(a.workId);
      const list = sectionsByWork.get(a.workId) ?? [];
      // Same name in different capitals is the same section; different
      // spellings are never merged here (that is an editorial call).
      if (!list.some((x) => x.toLowerCase() === s.toLowerCase())) list.push(s);
      sectionsByWork.set(a.workId, list);
    }
  }
  // A name that merely extends another ("X" and "X, Introduction") is the
  // same work spelled two ways, not two parts: no sections for that work.
  const nested = (l) => l.some((a) => l.some((b) => a !== b && b.toLowerCase().startsWith(a.toLowerCase())));
  const multi = new Map(
    [...sectionsByWork].filter(([id, l]) => (l.length >= 2 && !nested(l)) || (l.length === 1 && extending.has(id))),
  );
  for (const r of resources) {
    for (const a of r.associations) {
      if (a.scope?.scheme !== "numeric" || !a.referenceLabel || !multi.has(a.workId)) continue;
      const s = sectionOf(a.referenceLabel, titleOf(a.workId));
      if (s) a.scope.section = multi.get(a.workId).find((x) => x.toLowerCase() === s.toLowerCase());
    }
  }

  const portionWorks = new Set(
    resources.flatMap((r) => r.associations.filter((a) => a.scope?.portion !== undefined).map((a) => a.workId)),
  );

  const works = [...used].sort().map((id, i) => {
    const w = baseWorks.get(id);
    const e = extraWorks.get(id);
    const src = w ?? e;
    if (!src) throw new Error(`work ${id} not found in baseline or register`);
    const scheme = w
      ? /daf-optional-amud/.test(w.reference_scheme) ? "bavli" : numericWorks.has(id) ? "numeric" : null
      : numericWorks.has(id) ? "numeric" : null;
    const shown = displayTitle(src.title);
    return {
      id,
      title: shown,
      hebrewTitle: src.hebrew_title ?? null,
      category: w?.category ?? "Midrash",
      collection: w?.collection ?? null,
      author: w?.author ?? null,
      scheme,
      // The catalogued spelling stays searchable when the display spelling differs.
      aliases: shown === src.title ? (w?.aliases ?? []) : [...new Set([src.title, ...(w?.aliases ?? [])])],
      ...(multi.has(id) ? { sections: multi.get(id) } : {}),
      ...(portionWorks.has(id) ? { subunits: "portion" } : {}),
      order: i + 1,
    };
  });
  return { schema: "chavrusa-library-projection-1", works, resources };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("build-library-projection.mjs")) {
  const [regPath, basePath, outArg] = process.argv.slice(2);
  if (!regPath || !basePath) {
    console.error("usage: node scripts/build-library-projection.mjs <register.json> <baseline.json> [out.json]");
    process.exit(2);
  }
  const register = JSON.parse(readFileSync(regPath, "utf8"));
  const baseline = JSON.parse(readFileSync(basePath, "utf8"));
  const projection = buildProjection(register, baseline);
  // Verified extents (private, optional): applied to works by id; a title mismatch refuses the build.
  const boundsFile = new URL("../src/content/library/private/bounds.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  if (existsSync(boundsFile)) {
    const ev = JSON.parse(readFileSync(boundsFile, "utf8"));
    for (const [id, b] of Object.entries(ev)) {
      if (id.startsWith("_")) continue;
      const w = projection.works.find((x) => x.id === id);
      if (!w || w.title !== b.title) { console.error("bounds evidence does not match a work: " + id); process.exit(1); }
      const bounds = { ...b };
      delete bounds.title;
      delete bounds.evidence;
      w.bounds = bounds;
    }
  }
  // Private editorial evidence (optional files). Each entry must match an existing item exactly; nothing is invented.
  const priv = (name) => {
    const file = new URL("../src/content/library/private/" + name, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  };
  const refuse = (msg) => { console.error(msg); process.exit(1); };
  const commentary = priv("commentary.json");
  for (const [rid, c] of Object.entries(commentary ?? {})) {
    if (rid.startsWith("_")) continue;
    const r = projection.resources.find((x) => x.id === rid);
    const a = r?.associations.find((x) => x.workId === c.associationWorkId);
    if (!a) refuse("commentary evidence does not match a resource association: " + rid);
    const here = c.baseScope.from.join(":");
    if (!(a.referenceLabel ?? "").trim().endsWith(" " + here)) refuse("commentary base reference is not in the approved label: " + rid);
    a.commentary = { baseWorkId: c.baseWorkId, commentator: c.commentator, baseScope: c.baseScope, ...(c.evidenceUrl ? { evidenceUrl: c.evidenceUrl } : {}) };
  }
  const languages = priv("languages.json");
  for (const [rid, l] of Object.entries(languages ?? {})) {
    if (rid.startsWith("_")) continue;
    const r = projection.resources.find((x) => x.id === rid);
    if (!r || r.url !== l.evidenceUrl) refuse("language evidence must be for the resource's own destination: " + rid);
    r.languages = l.languages;
  }
  const structure = priv("structure.json");
  for (const [child, parent] of Object.entries(structure?.parents ?? {})) {
    const w = projection.works.find((x) => x.id === child);
    if (!w || !projection.works.some((x) => x.id === parent)) refuse("structure evidence names an unknown work: " + child);
    w.parentWorkId = parent;
  }
  const shelf = priv("shelf.json");
  if (shelf?.works) {
    for (const id of shelf.works) if (!projection.works.some((x) => x.id === id)) refuse("shelf names an unknown work: " + id);
    projection.shelf = shelf.works;
  }
  const { validateProjection } = loadLib("validate");
  const approvedIds = new Set(
    register.approved_listings.filter((l) => l.editorial_status === "approved_for_future_listing").map((l) => l.listing_id),
  );
  const heldIds = new Set(
    (register.remaining_held_resources ?? []).map((h) => h.listing_id ?? h.source_resource_id ?? h.id).filter(Boolean),
  );
  const errors = validateProjection(projection, { approvedIds, heldIds });
  if (errors.length) {
    console.error(`projection REFUSED (${errors.length} problems):`);
    for (const e of errors.slice(0, 40)) console.error(" - " + e);
    process.exit(1);
  }
  const out = resolve(outArg ?? new URL("../src/content/library/private/projection.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(projection));
  const structured = projection.resources.flatMap((r) => r.associations).filter((a) => a.scope && a.scope.scheme !== "unparsed").length;
  console.log(`projection written: ${out}`);
  console.log(`works ${projection.works.length}, resources ${projection.resources.length}, structured scopes ${structured}`);
}
