// Append-only refresh of scripts/fixtures/library-id-baseline.json (the permanent identity ledger).
//
//   node scripts/refresh-library-id-ledger.mjs          adds IDs published since the last refresh; refuses if any ledgered
//                                                        ID changed meaning without an amendment, or a withdrawn ID is back
//   node scripts/refresh-library-id-ledger.mjs --check  changes nothing; exits 1 if anything would be refused
//
// Run it in the same reviewed change that publishes Library records (it never blocks publication by itself: a record not
// yet in the ledger is simply not protected until it is added).
import { readFileSync, writeFileSync } from "node:fs";
import { resourceFingerprint, resourceLabel, workFingerprint, workLabel } from "./library-identity.mjs";

const root = new URL("..", import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const catalogue = read("src/content/library/catalogue.json");
const withdrawn = new Set(read("src/content/library/withdrawals.json").withdrawn);
const amendments = read("scripts/fixtures/library-id-amendments.json").amendments;
const ledgerPath = new URL("scripts/fixtures/library-id-baseline.json", root);
const ledger = JSON.parse(readFileSync(ledgerPath, "utf8"));
const check = process.argv.includes("--check");

const problems = [];
let added = 0;
for (const [kind, records, fp, label] of [
  ["works", catalogue.works, workFingerprint, workLabel],
  ["resources", catalogue.resources, resourceFingerprint, resourceLabel],
]) {
  for (const rec of records) {
    if (withdrawn.has(rec.id)) { problems.push(`${rec.id} is withdrawn but is in the catalogue`); continue; }
    const now = fp(rec);
    const was = ledger[kind][rec.id];
    if (!was) { ledger[kind][rec.id] = { fp: now, label: label(rec) }; added++; continue; }
    if (was.fp === now) continue;
    if (amendments.some((a) => a.id === rec.id && a.from === was.fp && a.to === now)) continue;
    problems.push(`${rec.id} (${was.label}) now means something different: ${label(rec)}. Keep its meaning, retire the ID in withdrawals.json and use a new one, or record a reviewed amendment {id, from:"${was.fp}", to:"${now}", reason}.`);
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
if (!check && added) {
  const sort = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  ledger.works = sort(ledger.works);
  ledger.resources = sort(ledger.resources);
  writeFileSync(ledgerPath, JSON.stringify(ledger, null, 1) + "\n");
}
console.log(`${check ? "would add" : "added"} ${added} new IDs; ledger holds ${Object.keys(ledger.works).length} works and ${Object.keys(ledger.resources).length} resources`);
