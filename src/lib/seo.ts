import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site";
import { locales, defaultLocale, type Locale } from "@/i18n/routing";

/**
 * The pages worth listing in the sitemap: the public ones a search result
 * should lead to. Log-in is a form with nothing to find, and Browse is a
 * signed-in tool whose signed-out preview stays out of the index (it says
 * `noindex`, see pageMetadata). Both are still public pages with their own
 * canonical links; they are just not advertised.
 */
export const SITEMAP_PATHS = [
  "",
  "/about",
  "/contact",
  "/signup",
  "/privacy",
  "/terms",
  "/safety",
] as const;

/** Open Graph locale codes, which want a region as well as a language. */
export const OG_LOCALES: Record<Locale, string> = {
  en: "en_US",
  he: "he_IL",
  fr: "fr_FR",
  es: "es_ES",
  yi: "yi_US",
};

export const SITE_NAME = "Chavrusa Link";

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

/**
 * The one share card, for every page and every language. `?v=` changes when
 * the picture does: WhatsApp, Facebook and the rest cache by address, so the
 * same address would keep showing the old card. The alt text is English in
 * every locale because it reads out the words in the picture.
 */
export const SHARE_IMAGE = {
  url: "/og-image.png?v=3",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Chavrusa Link. Find a Chavrusa. Connecting Jews through Torah learning. chavrusalink.com",
};

/**
 * Everything one page says about itself to a search engine and to a share
 * card: title, description, canonical and hreflang, Open Graph and Twitter
 * in the page's own language, and the indexing directive when there is one.
 *
 * Next replaces a layout's `openGraph` and `twitter` wholesale rather than
 * merging them, so each page has to carry the image itself. The share image
 * is the one shared card (SHARE_IMAGE) for every language.
 */
export function pageMetadata({
  locale,
  path,
  title,
  description,
  fullTitle = false,
  noindex = false,
}: {
  locale: string;
  path: string;
  title: string;
  description: string;
  /** The title already carries the brand, as the home page's does. */
  fullTitle?: boolean;
  noindex?: boolean;
}): Metadata {
  const heading = fullTitle ? title : `${title} | ${SITE_NAME}`;
  return {
    title: fullTitle ? { absolute: title } : heading,
    description,
    alternates: localeAlternates(locale, path),
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      url: localizedUrl(locale as Locale, path),
      locale: OG_LOCALES[locale as Locale],
      alternateLocale: locales
        .filter((other) => other !== locale)
        .map((other) => OG_LOCALES[other]),
      title: heading,
      description,
      images: [SHARE_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: heading,
      description,
      images: [{ url: SHARE_IMAGE.url, alt: SHARE_IMAGE.alt }],
    },
  };
}

/**
 * Organization and WebSite for the home page, as one JSON-LD graph. Only
 * what is true and public: the name, the address, the logo, the page's
 * language. No social profiles, no search action (there is no site search)
 * and no invented alternative names.
 */
export function homeStructuredData(locale: string, description: string) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/icon.png`,
        description,
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: SITE_NAME,
        url: `${SITE_URL}/`,
        inLanguage: locale,
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
    ],
  };
}
