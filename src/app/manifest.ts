import type { MetadataRoute } from "next";

/**
 * Web app manifest: makes the site installable ("Add to Home Screen") and is
 * the base for a later native wrapper. One start URL for everyone; the
 * language redirect in proxy.ts picks the right locale on launch.
 * Names are the brand, not translated site copy.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Chavrusa Link",
    short_name: "Chavrusa",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7f8fa",
    theme_color: "#1c4b8f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
