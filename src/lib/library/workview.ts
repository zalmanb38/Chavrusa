// Everything a work page shows, computed in one place and free of React, so
// the rules (classification, edition prompt, language facets, featured card,
// nearby references, commentaries) can be tested with synthetic fixtures.

import { classifyResources, scopeRelation, type Classified } from "./classify";
import { filterByLanguage, hasUnknownLanguage, languageFacets, type LanguageFacet } from "./language";
import { pickFeatured, rankResults, type Featured } from "./rank";
import {
  dafKey,
  parseNumericInput,
  parsePortionInput,
  parseReferenceInput,
  toBavliRequest,
} from "./reference";
import type { Format, Projection, ReferenceRequest, Relevance, Resource, Work } from "./types";
import { matchesFormat, type FormatFilter } from "./view";
import { roleOf } from "./roles";
import { splitSectionInput, stripUnitWord } from "./reference";
import { chapterUnits, checkRequest, deriveReferenceLink, derivedId, type DerivedLink, type Structures } from "./referencelinks";
import { deriveChabadLink } from "./chabadlinks";
import { perakimOf, perekAt, perekByNumber, type Perek, type PerakimTable } from "./perakim";

export interface WorkQuery {
  ref?: string;
  format?: FormatFilter;
  lang?: string[];
  ed?: string;
  /** Section of a numeric work that numbers its parts separately. */
  sec?: string;
}

/**
 * What the reference box said.
 *  browse            no reference chosen: the work's resources, unbadged
 *  results           a valid reference: classified against it
 *  ambiguous-daf     a bare daf number: the learner must choose the amud
 *  perek-unavailable a perek was asked for; no verified perek-to-daf mapping
 *  unreadable        the input is not a reference this work understands
 */
export type RefStatus =
  | "browse"
  | "results"
  | "ambiguous-daf"
  | "perek-unavailable"
  | "unreadable"
  | "choose-section"
  | "out-of-range";

export interface WorkView {
  refStatus: RefStatus;
  /** Which kind of reference box this work offers; null = none (list only). */
  box: "bavli" | "numeric" | null;
  request: ReferenceRequest | null;
  ambiguousDaf: number | null;
  /** Bavli: the verified Perek that contains the requested amud (null for other works or no table). */
  perek: Perek | null;
  /** Sections the work numbers separately, and the one chosen (valid or null). */
  sections: string[] | null;
  section: string | null;
  ranked: Classified[];
  byRelevance: Record<Relevance, Classified[]>;
  featured: Featured | null;
  facets: LanguageFacet[];
  unknownPresent: boolean;
  editions: string[];
  editionMatters: boolean;
  /** Text cards whose edition must be chosen first (shown, not linked). */
  blocked: Set<string>;
  /** Strict sequence: the adjacent amud / number. Never skips; not data-driven. */
  sequence: { previous: string | null; next: string | null };
  /** Nearest places that actually have a verified structured resource. */
  available: { previous: string | null; next: string | null };
  commentaries: { work: Work; items: Classified[] }[];
  /** Verified commentary on the selected passage. Own identity kept; never Exact or Partial coverage of the base. */
  mefarshim: Mefarshim[];
  /** Key of the requested place as used in URLs: "2a", "3:2". */
  refKey: string | null;
  /**
   * A "Direct link" for exactly the requested place, built from the verified structure table. Never stored, never
   * counted (it is in no count above), and null whenever a visible stored primary-text resource of the same provider
   * already satisfies the request, or the format / language filters would hide it.
   */
  derived: Classified | null;
  /** The same for Chabad.org, chapter or Siman only (preferred provider). */
  derivedChabad: Classified | null;
  /** Resources per format before the format filter narrows the list. */
  formatCounts: Record<"all" | Format, number>;
}

export interface Mefarshim {
  resource: Resource;
  /** The commentary's own association (its own work identity, label, edition). */
  association: Resource["associations"][number];
  commentator: string;
  /** Same passage, or a base reference that overlaps the selected range (narrower or wider). */
  /** same = exactly the passage; wider = covers a larger passage that contains it; narrower = covers only a part of it. */
  covers: "same" | "wider" | "narrower";
}

const EMPTY: Record<Relevance, Classified[]> = { exact: [], partial: [], related: [], discovery: [] };

/** Amud positions (daf*2, +1 for b). The floor is 2a unless the work verifiably starts later (Tamid starts at 25b). */
export function bavliExtent(work: Work): { first: number; last: number | null } {
  const b = work.bounds;
  const first = b?.firstDaf !== undefined ? b.firstDaf * 2 + (b.firstAmud === "b" ? 1 : 0) : 4;
  const last = b?.lastDaf !== undefined ? b.lastDaf * 2 + (b.lastAmud === "b" ? 1 : 0) : null;
  return { first: Math.max(first, 4), last };
}

function placeKey(r: ReferenceRequest): string {
  return r.scheme === "bavli" ? dafKey(r.daf, r.amud) : r.parts.join(":") + (r.portion ? `p${r.portion}` : "");
}

/** Sortable position of a structured scope's start, for nearby references. */
function startOf(scope: Resource["associations"][number]["scope"]): { key: string; pos: number[] } | null {
  if (!scope || scope.scheme === "unparsed") return null;
  if (scope.scheme === "bavli") {
    if (scope.from.amud === null) return null;
    return { key: dafKey(scope.from.daf, scope.from.amud), pos: [scope.from.daf, scope.from.amud === "b" ? 1 : 0] };
  }
  return { key: scope.from.join(":"), pos: scope.from };
}

function cmp(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Stored primary text, as opposed to commentary, audio or a landing page: only these can make a Direct link redundant. */
const PRIMARY_TEXT = new Set(["text_reference", "text_selection"]);

/**
 * Plain primary text of `workId`: a TEXT resource (never audio/video) with a primary-text relationship, no structured commentary link,
 * and the Main Text role. An explicit role never replaces the format and relationship checks, so a mislabelled audio or unrelated
 * resource can neither be promoted to the exact chapter nor hide a Direct link.
 */
const isPlainPrimaryText = (i: Classified, workId: string): boolean =>
  i.resource.format === "text" &&
  PRIMARY_TEXT.has(i.association.relationship) &&
  !i.association.commentary &&
  roleOf(i.resource, i.association, workId) === "main";

export function buildWorkView(p: Projection, work: Work, q: WorkQuery, structures?: Structures | null, withdrawn: readonly Resource[] = [], chabad?: unknown, perakim?: PerakimTable | null): WorkView {
  const box = work.scheme === "bavli" ? "bavli" : work.scheme === "numeric" ? "numeric" : null;
  // Commentary on this work (Mefarshim) is never base-text coverage: it is listed in its own section.
  const explainsThis = (a: Resource["associations"][number]) => a.commentary?.baseWorkId === work.id;
  const own = p.resources.filter((r) => r.associations.some((a) => a.workId === work.id && !explainsThis(a)));

  // 1. Resolve the reference box into a request, or an honest status.
  let refStatus: RefStatus = "browse";
  let request: ReferenceRequest | null = null;
  let ambiguousDaf: number | null = null;
  const sections = work.sections && work.sections.length > 0 ? work.sections : null;
  let section = sections && q.sec && sections.includes(q.sec) ? q.sec : null;
  let raw = (q.ref ?? "").trim();
  // "Orach Chaim 25", "YD 1", "Bereishis 1": a section named in the box chooses that section and leaves the number.
  if (raw && box === "numeric" && sections) {
    const named = splitSectionInput(raw, sections);
    if (named) {
      section = named.section;
      raw = named.rest;
    }
  }
  if (raw && box === "numeric") raw = stripUnitWord(raw);
  if (raw && box === "bavli") {
    const parsed = parseReferenceInput(raw);
    if (parsed.kind === "daf") {
      const r = toBavliRequest(work.id, parsed) as Extract<ReferenceRequest, { scheme: "bavli" }>;
      request = r;
      refStatus = "results";
      // A valid reference is not the same as available coverage: only a verified
      // extent can call a reference out of range; anything inside it is simply
      // shown with whatever resources exist (possibly none).
      const here = r.daf * 2 + (r.amud === "b" ? 1 : 0);
      const { first, last } = bavliExtent(work);
      if (here < first || (last !== null && here > last)) {
        request = null;
        refStatus = "out-of-range";
      }
    } else if (parsed.kind === "ambiguous-daf") {
      ambiguousDaf = parsed.daf;
      refStatus = "ambiguous-daf";
    } else if (parsed.kind === "perek") {
      // A Perek opens at its first amud (the verified Perek→Daf table); a tractate with no table keeps the honest "unavailable".
      const pk = perekByNumber(perakim, work.id, parsed.perek);
      if (pk) {
        request = toBavliRequest(work.id, { kind: "daf", daf: pk.from[0], amud: pk.from[1] }) as Extract<ReferenceRequest, { scheme: "bavli" }>;
        refStatus = "results";
        
      } else refStatus = perakimOf(perakim, work.id) ? "out-of-range" : "perek-unavailable";
    } else {
      refStatus = "unreadable";
    }
  } else if (raw && box === "numeric") {
    const parsed = work.subunits === "portion" ? parsePortionInput(raw) : parseNumericInput(raw);
    if (parsed.kind === "numeric" && sections && !section) {
      refStatus = "choose-section";
    } else if (parsed.kind === "numeric") {
      const portion = (parsed as { portion?: number }).portion;
      request = { scheme: "numeric", workId: work.id, parts: parsed.parts, ...(section ? { section } : {}), ...(portion ? { portion } : {}) };
      refStatus = "results";
      const last = work.bounds?.lastChapter;
      if (last !== undefined && parsed.parts[0] > last) {
        request = null;
        refStatus = "out-of-range";
      }
    } else {
      refStatus = "unreadable";
    }
  } else if (raw) {
    // A reference was asked for on a work that has no reference navigation.
    refStatus = "unreadable";
  }

  // A place outside the verified structure is out of range, whatever the work's other bounds say.
  if (request && structures && Object.hasOwn(structures.works ?? {}, work.id)) {
    const c = checkRequest(work.id, request, structures);
    if (!c.ok && c.reason === "out-of-range") {
      request = null;
      refStatus = "out-of-range";
    }
  }

  // 2. Classified items, or the plain list.
  let items: Classified[];
  if (request) {
    items = classifyResources(own, request);
  } else {
    items = own.map((resource) => ({
      resource,
      relevance: "related" as Relevance,
      association: resource.associations.find((a) => a.workId === work.id)!,
    }));
  }

  // A stored primary-text resource whose scope is exactly one whole chapter (first verse to the last verified verse) IS the
  // chapter: for a chapter request the generic classifier calls a verse-range scope Partial, so promote it, but only against a
  // verified chapter length and only for plain text_reference / text_selection of this work. Nothing else changes relevance.
  if (request && request.scheme === "numeric" && structures && request.parts.length === 1 && !request.section && request.portion === undefined) {
    const c = request.parts[0];
    const last = chapterUnits(structures, work.id, c);
    if (last !== null) {
      items = items.map((i) => {
        const sc = i.association.scope;
        const whole =
          i.relevance === "partial" &&
          isPlainPrimaryText(i, work.id) &&
          sc?.scheme === "numeric" && !sc.section && sc.portion === undefined &&
          sc.from.length === 2 && sc.to.length === 2 && sc.from[0] === c && sc.to[0] === c && sc.from[1] === 1 && sc.to[1] === last;
        return whole ? { ...i, relevance: "exact" as Relevance } : i;
      });
    }
  }

  // 3. Facets come from everything that could be shown, before narrowing.
  const all = items.map((i) => i.resource);
  const facets = languageFacets(all);
  const unknownPresent = hasUnknownLanguage(all);
  // An edition is a real choice only when it names an edition: a label that just repeats the provider ("Sefaria", "Chabad.org") is
  // two sources, not two editions, and printings of one edition differing only by year ("Divrei Shalom edition, 5777 / 5785") are one choice.
  const editionOf = (i: Classified): string | undefined => {
    const e = i.association.edition;
    return e && e.trim().toLowerCase() !== i.resource.provider.trim().toLowerCase() ? e : undefined;
  };
  const familyOf = (e: string): string => e.replace(/,?\s*(?:5\d{3}|(?:19|20)\d{2})$/, "");
  const editions = [
    ...new Set(
      items.filter((i) => i.resource.format === "text" && editionOf(i)).map((i) => familyOf(editionOf(i)!)),
    ),
  ];
  const editionMatters = editions.length > 1;
  const formatCounts = { all: items.length, text: 0, audio: 0, video: 0, mixed: 0 } as Record<"all" | Format, number>;
  for (const i of items) formatCounts[i.resource.format as Format] += 1;
  const ed = (q.ed ?? "").slice(0, 80);

  // 4. Narrow by the learner's choices.
  let shown = items.filter((i) => matchesFormat(i.resource.format as Format, q.format ?? "all"));
  shown = filterByLanguage(shown, q.lang ?? []);
  // An older link naming one printing ("…, 5777") still resolves to its edition.
  const edValid = editionMatters && editions.includes(familyOf(ed)) ? familyOf(ed) : "";
  if (edValid) {
    shown = shown.filter((i) => i.resource.format !== "text" || !editionOf(i) || familyOf(editionOf(i)!) === edValid);
  }
  const prefs = { languages: [] as string[], format: q.format && q.format !== "all" ? (q.format as Format) : null };
  const ranked = request ? rankResults(shown, prefs) : [...shown].sort((a, b) => a.resource.order - b.resource.order);
  const featured = request ? pickFeatured(ranked, prefs) : null;

  const byRelevance: Record<Relevance, Classified[]> = { exact: [], partial: [], related: [], discovery: [] };
  for (const i of ranked) byRelevance[i.relevance].push(i);

  const blocked = new Set<string>();
  if (editionMatters && !edValid && request) {
    // Only a requested place needs an edition first; the plain list of a work is never held back.
    for (const i of ranked) {
      if (i.resource.format === "text" && editionOf(i)) blocked.add(i.resource.id);
    }
  }

  // 5. Nearby references: places this work has a verified, structured
  // resource for. Never guessed from the sefer's length.
  const available = { previous: null as string | null, next: null as string | null };
  const sequence = { previous: null as string | null, next: null as string | null };
  if (request) {
    // Sequential navigation follows the text itself. The lower bound is real
    // (a masechta opens at 2a; a chapter number starts at 1). No upper bound
    // is claimed because the projection holds no verified length.
    if (request.scheme === "bavli") {
      const idx = request.daf * 2 + (request.amud === "b" ? 1 : 0);
      const mk = (i: number) => dafKey(Math.floor(i / 2), i % 2 ? "b" : "a");
      const ext = bavliExtent(work);
      sequence.previous = idx > ext.first ? mk(idx - 1) : null;
      // Next exists only when the end of the work is verified. Without a
      // verified bound it could lead past the last amud, so none is offered;
      // the learner still has the reference box and the nearest references
      // that really have resources.
      const lastIdx = ext.last;
      sequence.next = lastIdx !== null && idx < lastIdx ? mk(idx + 1) : null;
    } else {
      const parts = request.parts.slice();
      const last = parts.length - 1;
      if (parts[last] > 1) sequence.previous = [...parts.slice(0, last), parts[last] - 1].join(":");
      const cap = work.bounds?.lastChapter;
      // Only a verified chapter bound allows a Next, and only at chapter level;
      // deeper numbers (verses, mishnayos, portions) have no verified extent.
      sequence.next = cap !== undefined && last === 0 && parts[0] < cap ? String(parts[0] + 1) : null;
    }
    const here = request.scheme === "bavli" ? [request.daf, request.amud === "b" ? 1 : 0] : request.parts;
    const starts = new Map<string, number[]>();
    for (const r of own) {
      for (const a of r.associations) {
        if (a.workId !== work.id) continue;
        const s = startOf(a.scope);
        if (s && ((request.scheme === "bavli") === (a.scope?.scheme === "bavli"))) starts.set(s.key, s.pos);
      }
    }
    const list = [...starts.entries()].sort((a, b) => cmp(a[1], b[1]));
    for (const [key, pos] of list) {
      if (cmp(pos, here) < 0) available.previous = key;
      else if (cmp(pos, here) > 0 && available.next === null) available.next = key;
    }
  }

  // 6. Mefarshim: independent works that comment on this one. Only exact or
  // partial relationships to the requested reference appear.
  const commentaries = request
    ? p.works
        .filter((w) => w.commentaryOn?.workId === work.id)
        .map((cw) => ({
          work: cw,
          items: classifyResources(
            p.resources.filter((r) => r.associations.some((a) => a.workId === cw.id)),
            { ...request, workId: cw.id },
          ).filter((c) => c.relevance === "exact" || c.relevance === "partial"),
        }))
        .filter((c) => c.items.length > 0)
    : [];

  // 7. Mefarshim on the selected passage, from their structured commentary link
  // only: same passage, or a commentary on a part inside the selected range.
  const mefarshim: Mefarshim[] = [];
  if (request) {
    for (const resource of p.resources) {
      for (const association of resource.associations) {
        const c = association.commentary;
        if (!c || c.baseWorkId !== work.id) continue;
        const rel = scopeRelation(c.baseScope, request);
        if (!rel) continue;
        if (!matchesFormat(resource.format as Format, q.format ?? "all")) continue;
        if (filterByLanguage([{ resource }], q.lang ?? []).length === 0) continue;
        mefarshim.push({ resource, association, commentator: c.commentator, covers: rel });
        break;
      }
    }
    const rank = { same: 0, wider: 1, narrower: 2 } as const;
    mefarshim.sort((a, b) => rank[a.covers] - rank[b.covers] || a.commentator.localeCompare(b.commentator) || a.resource.order - b.resource.order);
  }

  // 8. Direct links: only for a valid request, never counted, never replacing stored primary text from the same provider.
  const directItem = (link: DerivedLink | null): Classified | null => {
    if (!link) return null;
    const item: Classified = {
      relevance: "exact",
      association: { workId: work.id, relationship: "text_reference", scope: link.scope, referenceLabel: link.key },
      resource: { id: derivedId(work.id, `${link.provider === "Sefaria" ? "" : "c"}${link.key}`), url: link.url, title: `${work.title} ${link.key}`, provider: link.provider, format: "text", language: null, associations: [], order: -1 },
    };
    const visible = matchesFormat("text", q.format ?? "all") && filterByLanguage([item], q.lang ?? []).length > 0;
    // Only an EXACT, eligible card can make the Direct link redundant: plain primary text of this work (see isPlainPrimaryText), from the
    // same provider, not edition-blocked. A partial card never does, even at the same URL: it is listed as Partial and the exact answer
    // must still be offered.
    const satisfied = ranked.some(
      (i) => i.relevance === "exact" && i.resource.provider === link.provider && isPlainPrimaryText(i, work.id) && !blocked.has(i.resource.id),
    );
    // A chosen edition is a promise about which edition is shown; a Direct link makes no edition claim, so it steps aside.
    return visible && !satisfied && !edValid ? item : null;
  };
  const derived = request && structures ? directItem(deriveReferenceLink(work.id, request, structures, p.resources, withdrawn)) : null;
  const derivedChabad = request && chabad ? directItem(deriveChabadLink(work.id, request, chabad, withdrawn)) : null;

  return {
    refStatus,
    box,
    request,
    ambiguousDaf,
    perek: request && request.scheme === "bavli" ? perekAt(perakim, work.id, request.daf, request.amud) : null,
    sections,
    section,
    ranked,
    byRelevance: request ? byRelevance : { ...EMPTY },
    featured,
    facets,
    unknownPresent,
    editions,
    editionMatters,
    blocked,
    sequence,
    available,
    commentaries,
    mefarshim,
    derived,
    derivedChabad,
    refKey: request ? placeKey(request) : null,
    formatCounts,
  };
}
