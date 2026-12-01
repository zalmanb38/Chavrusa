import type { MetadataRoute } from "next";
import { locales, defaultLocale } from "@/i18n/routing";
import { PUBLIC_PATHS, localizedUrl } from "@/lib/seo";

// The list of paths and the way a localized URL is built both live in
// lib/seo.ts now, shared with the canonical and hreflang links each page
// carries in its own <head>, so the sitemap and the pages cannot disagree
// about what is public or where it lives.
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.map((path) => ({
    url: localizedUrl(defaultLocale, path),
    lastModified: new Date(),
    alternates: {
      languages: Object.fromEntries(
        locales.map((locale) => [locale, localizedUrl(locale, path)]),
      ),
    },
  }));
}
