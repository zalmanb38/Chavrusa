// After `next build`: the small public pages must be prerendered static in every language (so the CDN can serve them
// without running the app). Run by `npm run verify`. Fails if the shared layout starts reading the session again.
import { existsSync } from "node:fs";

const pages = ["about", "contact", "safety", "terms", "privacy", "login", "signup", "forgot-password", "reset-password"];
const missing = [];
for (const l of ["en", "he", "fr", "es"]) {
  for (const p of pages) {
    if (!existsSync(new URL(`../.next/server/app/${l}/${p}.html`, import.meta.url))) missing.push(`${l}/${p}`);
  }
}
for (const l of ["en", "he", "fr", "es"]) {
  if (!existsSync(new URL(`../.next/server/app/${l}.html`, import.meta.url))) missing.push(`${l} (home)`);
}
if (missing.length) {
  console.error("Not prerendered static (the layout is reading the session again?):", missing.join(", "));
  process.exit(1);
}
console.log(`Public pages are static: ${pages.length * 4 + 4} pages checked.`);
