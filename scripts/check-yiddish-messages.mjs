// node scripts/check-yiddish-messages.mjs
// Every Yiddish string must parse as ICU MessageFormat and use exactly the same arguments as English.
import { readFileSync } from "node:fs";
import { IntlMessageFormat } from "intl-messageformat";

const en = JSON.parse(readFileSync(new URL("../messages/en.json", import.meta.url), "utf8"));
const yi = JSON.parse(readFileSync(new URL("../messages/yi.json", import.meta.url), "utf8"));
const args = (ast, out = new Set()) => {
  for (const n of ast) {
    if (n.value !== undefined && n.type !== 0 && typeof n.value === "string") out.add(n.value);
    if (n.options) for (const o of Object.values(n.options)) args(o.value, out);
  }
  return out;
};
let bad = 0, n = 0;
const walk = (e, y, path) => {
  for (const [k, v] of Object.entries(y)) {
    const p = path + k;
    if (e?.[k] === undefined) { console.log("UNKNOWN KEY", p); bad++; continue; }
    if (typeof v === "object") { walk(e[k], v, p + "."); continue; }
    n++;
    try {
      const a = [...args(new IntlMessageFormat(e[k], "en").getAst())].sort().join();
      const b = [...args(new IntlMessageFormat(v, "yi").getAst())].sort().join();
      if (a !== b) { console.log("ARGUMENTS", p, a, "vs", b); bad++; }
    } catch (err) { console.log("PARSE", p, err.message); bad++; }
  }
};
walk(en, yi, "");
console.log(`${n} Yiddish strings checked, ${bad} problems`);
process.exit(bad ? 1 : 0);
