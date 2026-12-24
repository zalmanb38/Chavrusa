import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Signed-in-only pages and anything with a token in the URL (reset-password,
// forgot-password) aren't useful to index and shouldn't end up cached by a
// crawler. The locale prefix is a wildcard (/*/admin) so one rule covers all
// four languages instead of four.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/*/admin",
          "/*/profile",
          "/*/requests",
          "/*/matches",
          "/*/notifications",
          "/*/reset-password",
          "/*/forgot-password",
        ],
      },
      // Bulk scrapers and SEO-tool crawlers that send no visitors. Search
      // engines, social previews and AI search/assistant bots stay allowed.
      {
        userAgent: [
          "Amazonbot",
          "Bytespider",
          "PetalBot",
          "AhrefsBot",
          "SemrushBot",
          "MJ12bot",
          "DotBot",
          "DataForSeoBot",
          "ImagesiftBot",
          "Barkrowler",
        ],
        disallow: "/",
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
