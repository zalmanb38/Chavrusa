import { libraryEnabled } from "../library/release";
import { availability, memberAllowed } from "./config";

/** The page, menu link and disclosures exist only while the feature can answer. */
export function aiChavrusaOffered(memberId?: string | null): boolean {
  const gate = availability(process.env);
  if (!gate.enabled || !libraryEnabled()) return false;
  // During the private evaluation (allow-list set) nothing shows to anyone else,
  // including the public privacy and terms pages.
  return memberAllowed(gate.config, memberId ?? null) && (gate.config.allowedMemberIds === null || Boolean(memberId));
}

/** Feature configured at all (ignores the allow-list); used before the member is known. */
export function aiChavrusaConfigured(): boolean {
  return availability(process.env).enabled && libraryEnabled();
}

/** True only when the offline demo provider answers; any real provider keeps the full disclosure. */
export function aiChavrusaIsDemo(): boolean {
  const gate = availability(process.env);
  return gate.enabled && gate.config.provider === "demo";
}
