// Post-build safeguard: scan a production build for the private library
// catalogue. Usage (after `npm run build` with LIBRARY_MODE unset):
//   node scripts/check-library-exposure.mjs
// Reads the git-ignored private projection if it exists locally, then fails
// if any resource URL, resource ID or work ID appears in the build output.
// The scan skips .next/cache (build cache) and .next/dev (dev server output).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const priv = "src/content/library/private/projection.json";
if (!existsSync(priv)) {
  console.log("No private projection here: nothing to scan for. (Skipped.)");
  process.exit(0);
}
if (!existsSync(".next/BUILD_ID")) {
  console.error("No production build found (.next/BUILD_ID). Run `npm run build` first.");
  process.exit(2);
}
const p = JSON.parse(readFileSync(priv, "utf8"));
const needles = new Set();
// URLs are distinctive. IDs are scanned only in their full form (R0004,
// W0041), as whole words, so short minified identifiers cannot false-match.
const idPattern = /^[RW]\d{4}$/;
for (const r of p.resources) {
  needles.add(r.url);
  if (idPattern.test(r.id)) needles.add(r.id);
}
for (const w of p.works) if (idPattern.test(w.id)) needles.add(w.id);
const whole = (text, n) => (idPattern.test(n) ? new RegExp(`(?<![A-Za-z0-9])${n}(?![A-Za-z0-9])`).test(text) : text.includes(n));
const hits = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const f = join(dir, name);
    if (f === join(".next", "cache") || f === join(".next", "dev")) continue;
    if (statSync(f).isDirectory()) walk(f);
    else if (!/\.(png|jpg|jpeg|webp|avif|ico|woff2?|map)$/i.test(f)) {
      const text = readFileSync(f, "utf8");
      for (const n of needles) if (whole(text, n)) { hits.push(`${f}: ${n}`); break; }
    }
  }
}
walk(".next");
if (existsSync("public")) walk("public");
if (hits.length) {
  console.error(`EXPOSED: ${hits.length} build file(s) contain private catalogue data:\n` + hits.slice(0, 20).join("\n"));
  process.exit(1);
}
console.log(`OK: scanned ${needles.size} catalogue identifiers/URLs; none appear in the production build output.`);
