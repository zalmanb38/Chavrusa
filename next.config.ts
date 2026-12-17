import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { SECURITY_HEADERS, NOINDEX_PATH_PATTERN } from "./src/lib/security-headers";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Private, signed-in and token-bearing pages must never be indexed,
      // even if a crawler reaches one through a link. A header covers every
      // page under these segments without touching each page's metadata.
      {
        source: `/:locale(en|he|fr|es)/${NOINDEX_PATH_PATTERN}`,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
