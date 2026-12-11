// Builds the PUBLIC catalogue candidate from the git-ignored private projection.
//   node scripts/build-public-catalogue.mjs <output-file> --authorized-by "<name>" --authorized-on YYYY-MM-DD [--manifest-id <id>]
// It writes only to the path given (use a folder outside the repository for review). It publishes nothing and never
// changes LIBRARY_PUBLIC_RELEASED. The release authorization fields are required and must come from the owner's
// release approval; they are never invented here.
//
// What the public file differs from the private projection by:
//   - the unverified per-resource `languages` hint is removed (those resources show as "Language not stated");
//   - a `release` manifest is added, binding every resource's destination, title and mappings (see validate.ts).
// Held records and private data are not in the private projection, so they cannot reach this file.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const args = process.argv.slice(2);
const out = args[0];
const opt = (n) => { const i = args.indexOf(n); return i > 0 ? args[i + 1] : undefined; };
const authorizedBy = opt("--authorized-by"), authorizedOn = opt("--authorized-on");
if (!out || out.startsWith("--") || !authorizedBy || !/^\d{4}-\d{2}-\d{2}$/.test(authorizedOn ?? "")) {
  console.error('Usage: node scripts/build-public-catalogue.mjs <output-file> --authorized-by "<name>" --authorized-on YYYY-MM-DD [--manifest-id <id>]');
  process.exit(2);
}
const priv = "src/content/library/private/projection.json";
if (!existsSync(priv)) { console.error("No private projection here."); process.exit(2); }

const { bindingOf, validateProjection } = loadLib("validate");
const raw = readFileSync(priv);
const p = JSON.parse(raw);
const stripped = p.resources.filter((r) => r.languages !== undefined).length;
const resources = p.resources.map(({ languages, ...rest }) => rest);
const bindings = Object.fromEntries(resources.map((r) => [r.id, bindingOf(r)]));
const manifestId = opt("--manifest-id") ?? "lib-" + createHash("sha256").update(raw).digest("hex").slice(0, 12);
const pub = { ...p, resources, release: { manifestId, authorizedBy, authorizedOn, bindings } };

const errors = validateProjection(pub, { requireRelease: true });
if (errors.length) { console.error("Refused:\n" + errors.slice(0, 10).join("\n")); process.exit(1); }
writeFileSync(out, JSON.stringify(pub));
console.log(JSON.stringify({ out, works: pub.works.length, resources: resources.length, languageHintsRemoved: stripped, manifestId, validates: true }));
