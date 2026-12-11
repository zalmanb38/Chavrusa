// Which Torah-learning unit a requested reference is, so wording can say Possuk, Daf, Amud, Mishnah, Siman, Se'if or Perek
// and fall back to "reference" when the type is not clear. Pure and data-free: it reads only the request and the work's
// catalogue category. The words themselves live in the approved copy (Library.unit.*).

import type { ReferenceRequest, Work } from "./types";

export type UnitKey = "possuk" | "daf" | "amud" | "mishnah" | "siman" | "seif" | "perek" | "ref";

/** The unit of the requested place. A bare chapter number is a Perek in every chapter-based sefer except Halacha, where it is a Siman. */
export function unitOf(work: Pick<Work, "category">, request: ReferenceRequest | null): UnitKey {
  if (!request) return "ref";
  // A Bavli request always names its amud (a bare daf is never a request: the page asks which amud first), so the unit
  // is the Amud; a request that somehow lacks one would be a Daf.
  if (request.scheme === "bavli") return request.amud ? "amud" : "daf";
  if (request.portion !== undefined || request.section) return "ref";
  const n = request.parts.length;
  if (work.category === "Halacha") return n === 1 ? "siman" : n === 2 ? "seif" : "ref";
  if (work.category === "Tanach") return n === 1 ? "perek" : n === 2 ? "possuk" : "ref";
  if (work.category === "Mishnah") return n === 1 ? "perek" : n === 2 ? "mishnah" : "ref";
  return n === 1 ? "perek" : "ref";
}

/** Copy key of the "this X" phrase, singular or plural. */
export function unitCopyKey(unit: UnitKey, plural = false): string {
  return `unit.${unit}${plural ? "P" : ""}`;
}
