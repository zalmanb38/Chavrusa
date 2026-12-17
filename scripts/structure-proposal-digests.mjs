// Prints the digest of each proposed reference structure. It approves nothing.
import { readFileSync } from "node:fs";
import { loadLib } from "./library-ts.mjs";

const { proposalDigest } = loadLib("structuredata");
const p = JSON.parse(readFileSync(new URL("../src/content/library/proposed-structures.json", import.meta.url), "utf8"));
for (const [work, w] of Object.entries(p.works)) console.log(work, Object.keys((w.sefaria ?? w.chabad).sections).length, "parts", proposalDigest(w));
