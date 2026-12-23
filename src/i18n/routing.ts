import { defineRouting } from "next-intl/routing";

export type Locale = "en" | "he" | "fr" | "es" | "yi";

/**
 * Yiddish (Hebrew script, right to left) is wired but OFF until a native
 * speaker has reviewed the translation (Zalman, 23 Dec 2026). Turn on with
 * NEXT_PUBLIC_YIDDISH_ENABLED=true (build-time) only after that review.
 * Missing Yiddish strings fall back to English (see request.ts).
 */
export const YIDDISH_ENABLED = process.env.NEXT_PUBLIC_YIDDISH_ENABLED === "true";

const PUBLIC_LOCALES = ["en", "he", "fr", "es"] as const;

export const locales: readonly Locale[] = YIDDISH_ENABLED
  ? [...PUBLIC_LOCALES, "yi"]
  : PUBLIC_LOCALES;

export const defaultLocale: Locale = "en";

export const localeNames: Record<Locale, string> = {
  en: "English",
  he: "עברית",
  fr: "Français",
  es: "Español",
  yi: "ייִדיש",
};

export const rtlLocales: readonly Locale[] = ["he", "yi"];

export function isRtl(locale: string): boolean {
  return (rtlLocales as readonly string[]).includes(locale);
}

export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: "always",
});
