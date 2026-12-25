import type { EndorsementEntry } from "@/lib/endorsements/types";

/**
 * The published endorsements. Empty until each entry has the endorser's
 * recorded permission and the owner's approval — an empty list renders
 * nothing anywhere on the site (no placeholders).
 *
 * To add one: append an object here with approval.status "approved" and
 * publicationPermission true. See docs/endorsements.md.
 */
export const ENDORSEMENTS: EndorsementEntry[] = [];
