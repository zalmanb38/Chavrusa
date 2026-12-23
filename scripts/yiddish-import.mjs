// Builds messages/yi.json from the translator workbook CSV.
// Usage: node scripts/yiddish-import.mjs path/to/workbook.csv
// Only rows with a Yiddish text AND "reviewer approved" = Y are imported;
// everything else stays English (see src/i18n/request.ts).
import { readFileSync, writeFileSync } from "node:fs";

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = ""; rows.push(row); row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const file = process.argv[2];
if (!file) { console.error("usage: node scripts/yiddish-import.mjs workbook.csv"); process.exit(1); }
const rows = parseCsv(readFileSync(file, "utf8").replace(/^\uFEFF/, "")).slice(1);
const out = {};
let n = 0;
for (const [key, , yi, ok] of rows) {
  if (!key || !yi?.trim() || (ok ?? "").trim().toUpperCase() !== "Y") continue;
  const parts = key.split(".");
  let o = out;
  for (const p of parts.slice(0, -1)) o = o[p] ??= {};
  o[parts.at(-1)] = yi.trim();
  n++;
}
writeFileSync(new URL("../messages/yi.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(`Imported ${n} approved strings into messages/yi.json`);
