// Append-only refresh of scripts/fixtures/library-id-baseline.json (the permanent identity ledger).
//
//   node scripts/refresh-library-id-ledger.mjs                  adds IDs published since the last refresh; refuses if any
//                                                                ledgered ID changed meaning without an amendment, vanished
//                                                                without a withdrawal, or a withdrawn ID is back
//   node scripts/refresh-library-id-ledger.mjs --check          changes nothing; exits 1 if anything would be refused
//   node scripts/refresh-library-id-ledger.mjs --check --strict as --check, and ALSO exits 1 while any released ID is not yet
//                                                                recorded in the ledger. Run this before every release that
//                                                                carries Library records and before the Learning Center is
//                                                                switched on: success then means "every released ID is
//                                                                recorded", not merely "nothing recorded has changed".
//   node scripts/refresh-library-id-ledger.mjs --rebaseline     one-time move to a new fingerprint definition (FP_VERSION).
//                                                                It first proves every ledgered record is unchanged under the
//                                                                OLD definition, then writes the new fingerprints.
//   --root <dir>                                                 read and write another tree (the tests use a temp tree)
//
// Without --strict the check never blocks Library publication by itself: a record not yet in the ledger is simply not
// protected until it is added, which is why the refresh belongs in the same reviewed change that publishes the records.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { FP_VERSION, legacy, resourceFingerprint, resourceLabel, workFingerprint, workLabel } from "./library-identity.mjs";

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const rootArg = args.indexOf("--root");
const root = rootArg >= 0 ? new URL(pathToFileURL(resolve(args[rootArg + 1])).href.replace(/\/?$/, "/")) : new URL("..", import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const catalogue = read("src/content/library/catalogue.json");
const withdrawn = new Set(read("src/content/library/withdrawals.json").withdrawn);
const amendments = read("scripts/fixtures/library-id-amendments.json").amendments;
const ledgerPath = new URL("scripts/fixtures/library-id-baseline.json", root);
const ledger = JSON.parse(readFileSync(ledgerPath, "utf8"));
const check = flag("--check");
const strict = flag("--strict");
const rebaseline = flag("--rebaseline");

const kinds = [
  ["works", catalogue.works, workFingerprint, workLabel, "work"],
  ["resources", catalogue.resources, resourceFingerprint, resourceLabel, "resource"],
];
const problems = [];
let added = 0;
let rebased = 0;

if (ledger.version !== FP_VERSION && !rebaseline) {
  problems.push(`The ledger was written with fingerprint version ${ledger.version}; this tool uses version ${FP_VERSION}. Run it once with --rebaseline in a reviewed change.`);
}
if (rebaseline && ledger.version === FP_VERSION) problems.push(`The ledger is already at fingerprint version ${FP_VERSION}; nothing to rebaseline.`);
if (rebaseline && !legacy[ledger.version]) problems.push(`No definition of fingerprint version ${ledger.version} is available to prove the ledger unchanged.`);

if (!problems.length) {
  for (const [kind, records, fp, label, legacyKey] of kinds) {
    const byId = new Map(records.map((r) => [r.id, r]));
    for (const rec of records) {
      if (withdrawn.has(rec.id)) problems.push(`${rec.id} is withdrawn but is in the catalogue`);
    }
    if (byId.size !== records.length) problems.push(`${kind}: duplicate IDs in the catalogue`);
    // A ledgered ID may only leave the catalogue through a withdrawal record.
    for (const [id, was] of Object.entries(ledger[kind])) {
      if (!byId.has(id) && !withdrawn.has(id)) problems.push(`${id} (${was.label}) vanished without a withdrawal record. Restore it, or retire it in withdrawals.json.`);
    }
    for (const rec of records) {
      if (withdrawn.has(rec.id)) continue;
      const was = ledger[kind][rec.id];
      if (rebaseline) {
        if (!was) continue; // new since the old ledger: recorded below under the new definition
        const old = legacy[ledger.version][legacyKey](rec);
        const okOld = was.fp === old || amendments.some((a) => a.id === rec.id && a.from === was.fp && a.to === old);
        if (!okOld) { problems.push(`${rec.id} (${was.label}) changed meaning under the previous definition; fix it before rebaselining: ${label(rec)}.`); continue; }
        ledger[kind][rec.id] = { fp: fp(rec), label: was.label };
        rebased++;
        continue;
      }
      const now = fp(rec);
      if (!was) { ledger[kind][rec.id] = { fp: now, label: label(rec) }; added++; continue; }
      if (was.fp === now) continue;
      if (amendments.some((a) => a.id === rec.id && a.from === was.fp && a.to === now)) continue;
      problems.push(`${rec.id} (${was.label}) now means something different: ${label(rec)}. Keep its meaning, retire the ID in withdrawals.json and use a new one, or record a reviewed amendment {id, from:"${was.fp}", to:"${now}", reason}.`);
    }
  }
}
if (rebaseline && !problems.length) {
  // Records published after the old ledger are recorded now, under the new definition.
  for (const [kind, records, fp, label] of kinds) {
    for (const rec of records) if (!withdrawn.has(rec.id) && !ledger[kind][rec.id]) { ledger[kind][rec.id] = { fp: fp(rec), label: label(rec) }; added++; }
  }
  ledger.version = FP_VERSION;
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
if (strict && check && added) {
  console.error(`${added} released ID(s) are not recorded in the ledger. Run: node scripts/refresh-library-id-ledger.mjs`);
  process.exit(1);
}
if (!check && (added || rebased || rebaseline)) {
  const sort = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  ledger.works = sort(ledger.works);
  ledger.resources = sort(ledger.resources);
  writeFileSync(ledgerPath, JSON.stringify(ledger, null, 1) + "\n");
}
console.log(`${check ? "would add" : "added"} ${added} new IDs${rebaseline ? `; rebaselined ${rebased} to fingerprint version ${FP_VERSION}` : ""}; ledger holds ${Object.keys(ledger.works).length} works and ${Object.keys(ledger.resources).length} resources`);
