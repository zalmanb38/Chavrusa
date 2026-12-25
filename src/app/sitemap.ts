import type { MetadataRoute } from "next";
import { locales, defaultLocale } from "@/i18n/routing";
import { SITEMAP_PATHS, localizedUrl } from "@/lib/seo";
import { libraryPaths } from "@/lib/library/sitemap";
import { ENDORSEMENTS } from "@/content/endorsements/entries";

// One entry for every localized page, each carrying the full set of
// alternates (itself included) and x-default, which is what Google asks of
// a multilingual sitemap. The list of paths and the way a localized URL is
// built live in lib/seo.ts, shared with the canonical and hreflang links
// each page carries in its own <head>.
//
// There is no lastmod on purpose: the pages have no real modification
// date to report, and a date that changes on every request is ignored.
export default function sitemap(): MetadataRoute.Sitemap {
  const endorsed = ENDORSEMENTS.some((e) => e.approval.status === "approved" && e.approval.publicationPermission) ? ["/endorsements"] : [];
  return [...SITEMAP_PATHS, ...endorsed, ...libraryPaths()].flatMap((path) =>
    locales.map((locale) => ({
      url: localizedUrl(locale, path),
      alternates: {
        languages: {
          ...Object.fromEntries(
            locales.map((other) => [other, localizedUrl(other, path)]),
          ),
          "x-default": localizedUrl(defaultLocale, path),
        },
      },
    })),
  );
}
