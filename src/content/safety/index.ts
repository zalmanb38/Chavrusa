import type { SafetyDoc } from "./types";
import { en } from "./en";
import { he } from "./he";
import { fr } from "./fr";
import { es } from "./es";

const BY_LOCALE: Record<string, SafetyDoc> = { en, he, fr, es };

/** Falls back to English rather than 404ing on an unexpected locale. */
export function getSafetyContent(locale: string): SafetyDoc {
  return BY_LOCALE[locale] ?? en;
}
