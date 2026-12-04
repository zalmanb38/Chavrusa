import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site";
import { locales, defaultLocale, type Locale } from "@/i18n/routing";

/**
 * The pages a signed-out visitor can actually reach, and so the pages
 * worth telling a search engine about. /admin, /profile, /requests and
 * /matches all require a session; /forgot-password and /reset-password
 * carry a token in the URL rather than being pages worth indexing, and
 * robots.ts disallows them.
 *
 * Both the sitemap and each page's own canonical link read this list, so
 * the two cannot drift apart.
 */
export const PUBLIC_PATHS = [
  "",
  "/browse",
  "/about",
  "/contact",
  "/login",
  "/signup",
  "/privacy",
  "/terms",
  "/safety",
] as const;

/**
 * Every locale carries its prefix, English included: routing.ts sets
 * localePrefix: "always", so /browse answers 307 to /en/browse. Pointing
 * anything at the unprefixed form would hand the crawler a redirect to
 * resolve instead of the address itself.
 */
export function localizedUrl(locale: Locale, path: string) {
  return `${SITE_URL}/${locale}${path}`;
}

/**
 * The canonical and hreflang block for one page.
 *
 * The sitemap already carries hreflang alternates, which is more than
 * most sites manage, but a crawler that arrives at a page directly never
 * sees the sitemap. Without these two the four locales of one page look
 * like four competing pages with near-identical content, and they rank
 * against each other.
 *
 * canonical is the page's own locale, not English: each locale is a page
 * in its own right and should be the one indexed for its language.
 * x-default points at English as the fallback for a language we don't
 * publish.
 */
export function localeAlternates(
  locale: string,
  path: string,
): Metadata["alternates"] {
  return {
    canonical: localizedUrl(locale as Locale, path),
    languages: {
      ...Object.fromEntries(
        locales.map((other) => [other, localizedUrl(other, path)]),
      ),
      "x-default": localizedUrl(defaultLocale, path),
    },
  };
}
