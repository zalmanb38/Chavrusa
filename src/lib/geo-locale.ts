// First-visit language by country, from the request's country header (set by Vercel). Applies only to a bare path with no
// language cookie: an explicit /xx URL and a remembered choice always win, and an unknown country is English.

type Locale = "en" | "he" | "fr" | "es";

export function countryDefaultLocale(country: string | null | undefined): Locale {
  const c = (country ?? "").trim().toUpperCase();
  if (c === "IL") return "he";
  if (c === "FR") return "fr";
  return "en";
}

export const LOCALE_COOKIE = "NEXT_LOCALE";

/** Whether the path already names a language ("/he", "/he/browse"). */
export function hasLocalePrefix(pathname: string, locales: readonly string[]): boolean {
  return locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
}
