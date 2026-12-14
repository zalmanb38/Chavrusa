// Torah Library: shared types.
//
// The public projection is the only data the site ever reads. It carries
// approved fields and nothing else: no research notes, no approval history,
// no unapproved destinations. Everything here is import-free so the tests
// can load it without a bundler.

export type Locale = "en" | "he" | "fr" | "es";

/** Reference schemes the structured parser understands today. */
export type RefScheme = "bavli" | "numeric";

/** What the learner is looking for, resolved against one work. */
export type ReferenceRequest =
  | { scheme: "bavli"; workId: string; daf: number; amud: "a" | "b" }
  | { scheme: "numeric"; workId: string; parts: number[]; section?: string; portion?: number };

/** The part of a work a resource has been reviewed to cover. */
export type ResourceScope =
  /** One amud, or one daf whose amud is not fixed (amud = null). */
  | {
      scheme: "bavli";
      from: { daf: number; amud: "a" | "b" | null };
      to: { daf: number; amud: "a" | "b" | null };
    }
  /** A chapter / verse / siman range, as number lists (chapter, then verse). */
  | { scheme: "numeric"; from: number[]; to: number[]; section?: string; portion?: number }
  /** Reviewed as reference-specific, but not structured enough to match. */
  | { scheme: "unparsed" };

export type Relationship =
  | "text_reference"
  | "lesson_on_reference"
  | "text_selection"
  | "related_series"
  | "related_material"
  | "related_or_scoped_only"
  | "scoped_collection"
  | "work_landing"
  | "collection_only"
  | "named_work_index"
  | "named_sicha_study_page"
  | "starter_audiobook"
  | "dynamic_schedule"
  | "secondary_index"
  | "provider_index"
  | "bibliographic_record"
  | "discovery";

export type Format = "text" | "audio" | "video" | "media" | "mixed" | "catalogue";

export type Relevance = "exact" | "partial" | "related" | "discovery";

/**
 * Commentary on a passage of another work (Mefarshim). The association's own
 * workId stays the commentary's own identity; this says what it explains.
 * Never counts as Exact or Partial coverage of the base text.
 */
export interface CommentaryLink {
  /** The base work being explained. */
  baseWorkId: string;
  /** The commentator, as a name. */
  commentator: string;
  /** The precise base reference covered. Structured, never "unparsed". */
  baseScope: Exclude<ResourceScope, { scheme: "unparsed" }>;
  /** Page that evidences this scoped mapping. */
  evidenceUrl?: string;
}

/**
 * What a resource is on a Sefer's page, decided per association so the same
 * resource can be commentary on one work and primary text on another (Rambam's
 * Pirush Hamishnayos). Stored only where verified: commentary and targum.
 * Absent means "derive from relationship and format" (see roles.ts).
 */
export type AssociationRole = "main" | "commentary" | "targum" | "additional";

export interface Association {
  workId: string;
  /** Verified role of this resource on this work's page. Never inferred from a title. */
  role?: AssociationRole;
  relationship: Relationship;
  /** Reviewed scope; absent when the association is work-level only. */
  scope?: ResourceScope;
  /** Human label of the reviewed reference, for display only. */
  referenceLabel?: string;
  /** Edition name when the mapping is edition-specific. */
  edition?: string;
  /** Present when this resource comments on a passage of another work. */
  commentary?: CommentaryLink;
}

export interface Resource {
  id: string;
  url: string;
  title: string;
  provider: string;
  format: Format;
  /** Verified language of the teaching or text; null when not verified. */
  language: string | null;
  /** Verified set of languages at this resource's scoped destination (e.g. Hebrew and English). Resource-level only. */
  languages?: string[];
  associations: Association[];
  /** A provider or catalogue index that belongs to no single work. */
  standalone?: "discovery";
  /** Editorial order, used only as a stable tie-break. */
  order: number;
}

export interface Work {
  id: string;
  title: string;
  hebrewTitle: string | null;
  category: string;
  collection: string | null;
  author: string | null;
  scheme: RefScheme | null;
  aliases: string[];
  /** Parts of a numeric work that number independently (Tanya: Likutei Amarim, Shaar Hayichud...). */
  sections?: string[];
  /** The second number of this work is a daily portion, never a verse or paragraph. */
  subunits?: "portion";
  /** Verified extent. Absent means no bound is claimed. Never inferred. */
  /** Verified extent. firstDaf/firstAmud: where the work starts (Bavli default is 2a; Tamid starts at 25b). */
  bounds?: { firstDaf?: number; firstAmud?: "a" | "b"; lastDaf?: number; lastAmud?: "a" | "b"; lastChapter?: number };
  /** Structural parent (Shaar Habitachon sits under Chovos Halevavos). Navigation only; no coverage is inherited. */
  parentWorkId?: string;
  /** Independent work that comments on another (Mefarshim). */
  commentaryOn?: { workId: string; scheme: RefScheme };
  /** Editorial priority, lower first; stable tie-break for search. */
  order: number;
}

/** Present only on a projection authorized for public release. */
export interface ReleaseManifest {
  manifestId: string;
  authorizedBy: string;
  authorizedOn: string;
  /** resource id -> binding of its destination and mappings at release. */
  bindings?: Record<string, string>;
}

/** A short ordered path through approved resources. Complete or not shown. */
export interface PathwayStep {
  /** Free-form safe id for future step types: read, discuss, reflect, review, chavrusa, chazara, bechina. */
  kind?: string;
  /** Instruction text. Editorial wording: private until approved. */
  activity?: string;
  /** Resources the step depends on. Withdrawing one hides the whole pathway. */
  required: string[];
  /** Resources that help but never block. A withdrawn one just disappears. */
  optional: string[];
}

export interface Pathway {
  id: string;
  title: string;
  hebrewTitle: string | null;
  level?: string;
  minutes?: number | [number, number];
  prerequisites?: string[];
  objective?: string;
  coverageLimit?: string;
  steps: PathwayStep[];
  order: number;
}

export interface Projection {
  schema: "chavrusa-library-projection-1";
  release?: ReleaseManifest;
  works: Work[];
  resources: Resource[];
  pathways?: Pathway[];
  /** Editorial starting selection for the home page shelf: existing work IDs, in order. Not a ranking, not a coverage claim. */
  shelf?: string[];
}
