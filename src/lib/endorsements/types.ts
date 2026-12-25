import type { Locale } from "@/i18n/routing";

/**
 * One rabbinic endorsement. Entries are plain data: adding one means adding
 * an object to `src/content/endorsements/entries.ts` (plus an optional
 * photograph in /public) — no database, no new component.
 *
 * Nothing is shown on the public site unless `approval.status` is
 * "approved" AND `approval.publicationPermission` is true. Photographs,
 * translations and affiliations follow the same rule individually.
 */
export type EndorsementLetter = {
  /** Opening line exactly as written, e.g. "BSD." */
  opening?: string;
  /** Body paragraphs, verbatim and in order. */
  paragraphs: string[];
  /** Closing line exactly as written, e.g. "With Respect,". */
  closing?: string;
  /** Typed sign-off lines. Never an image of a signature. */
  signature: string[];
};

export type EndorsementApproval = {
  status: "pending" | "approved";
  /** Written permission for public display, excerpts and (separately) translation. */
  publicationPermission: boolean;
  approvedBy?: string;
  approvedAt?: string; // ISO date
  /** Where the permission is recorded (private coordination repo path or issue). */
  permissionRecord?: string;
};

export type EndorsementTranslation = {
  excerpt?: string;
  letter?: EndorsementLetter;
  /** A named reviewer and the owner's authorization — both required to show. */
  reviewedBy: string;
  authorized: boolean;
};

export type EndorsementEntry = {
  /** Stable, URL-safe, never reused. Becomes the #anchor on /endorsements. */
  id: string;
  name: string;
  /** Only a title the endorser has confirmed. */
  title?: string;
  /** An organisation named in the title or signature, linked to its own site. */
  link?: { label: string; href: string };
  /** Only an affiliation the endorser has confirmed; never implied. */
  affiliation?: string;
  /** Language of the original letter. */
  language: Locale;
  /** The approved homepage excerpt. Verbatim from the letter unless `excerptEdited` is set. */
  excerpt: string;
  /** True when the excerpt is an edited quotation approved by the endorser, not a verbatim extract. */
  excerptEdited?: boolean;
  /** The complete letter. Optional: a short statement may be excerpt-only. */
  letter?: EndorsementLetter;
  /** Link to the original document (PDF/scan), if one is approved for display. */
  original?: { href: string; label?: string };
  /** Only with the endorser's approval. */
  photo?: { src: string; alt: string };
  translations?: Partial<Record<Locale, EndorsementTranslation>>;
  approval: EndorsementApproval;
  /** Eligible for the homepage section. */
  featured?: boolean;
  /** Ascending. Lower shows first. */
  order: number;
};
