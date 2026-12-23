import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { SECURITY_HEADERS, NOINDEX_PATH_PATTERN } from "./src/lib/security-headers";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Static files under public/ keep their names between releases, so they cannot be
// "immutable", but they change rarely: a day in the browser and a week of
// stale-while-revalidate at the CDN stops repeat visitors and crawlers from
// re-requesting them on every page view.
const STATIC_ASSET_CACHE = [
  { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
];

const nextConfig: NextConfig = {
  images: {
    // Optimised variants are re-used for a week instead of the 4-hour default,
    // so image optimisation (CPU and origin transfer) runs far less often.
    minimumCacheTTL: 60 * 60 * 24 * 7,
  },
  async headers() {
    return [
      { source: "/photos/:path*", headers: STATIC_ASSET_CACHE },
      { source: "/fonts/:path*", headers: STATIC_ASSET_CACHE },
      { source: "/icons/:path*", headers: STATIC_ASSET_CACHE },
      { source: "/email/:path*", headers: STATIC_ASSET_CACHE },
      { source: "/:path*", headers: SECURITY_HEADERS },
      // The service worker must always be revalidated so updates reach members.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, max-age=0, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      // Private, signed-in and token-bearing pages must never be indexed,
      // even if a crawler reaches one through a link. A header covers every
      // page under these segments without touching each page's metadata.
      {
        source: `/:locale(en|he|fr|es|yi)/${NOINDEX_PATH_PATTERN}`,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
