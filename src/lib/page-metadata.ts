import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { pageMetadata } from "@/lib/seo";

/**
 * The metadata for a public page whose title and description live in the
 * `Meta` catalogue as `<key>Title` and `<key>Description`.
 */
export async function metaFor(
  locale: string,
  key: "home" | "about" | "browse" | "contact" | "signup" | "privacy" | "terms" | "safety" | "endorsements",
  path: string,
  options: { noindex?: boolean } = {},
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "Meta" });
  return pageMetadata({
    locale,
    path,
    title: t(`${key}Title`),
    description: t(`${key}Description`),
    fullTitle: key === "home",
    noindex: options.noindex,
  });
}
