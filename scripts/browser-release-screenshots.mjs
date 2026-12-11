// Full-page screenshots of the synthetic library at desktop and mobile widths, in English and Hebrew (RTL).
// Usage: node scripts/browser-release-screenshots.mjs <output-dir>. Synthetic data only; the private projection is hidden for the run.
import {mkdirSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {openSession} from "./browser-harness.mjs";
const out = process.argv[2];
if (!out) { console.error("Usage: node scripts/browser-release-screenshots.mjs <output-dir>"); process.exit(2); }
mkdirSync(out, {recursive: true});
const REAL = process.argv[3] === "--private-catalogue"; // private approved catalogue (git-ignored); output stays outside the repository
const s = await openSession({projection: REAL ? "keep" : "hide", port: 3114, debugPort: 9334});
if (!s) { console.log("SKIP: no Edge or Chrome found"); process.exit(0); }
const pages = REAL ? [
  ["home", "/en/library"], ["home-he", "/he/library"],
  ["work-bavli", "/en/library/W0041-talmud-bavli-berachos?ref=2a"], ["work-bavli-he", "/he/library/W0041-talmud-bavli-berachos?ref=2a"],
  ["work-mefarshim", "/en/library/W0040-mishnah-berachos?ref=1:1"], ["work-mefarshim-he", "/he/library/W0040-mishnah-berachos?ref=1:1"],
  ["work-mechilta", "/en/library/W0209-mekhilta-derabbi-yishmael"], ["search-standalone", "/en/library?q=Tanach+Project"],
  ["home-fr", "/fr/library"], ["home-es", "/es/library"], ["resources", "/en/library/resources"], ["resources-listen", "/en/library/resources?format=audio"], ["resources-he", "/he/library/resources"], ["resources-standalone", "/en/library/resources?scope=standalone"], ["resources-standalone-he", "/he/library/resources?scope=standalone&format=audio"], ["resources-standalone-fr", "/fr/library/resources?scope=standalone"], ["resources-standalone-es", "/es/library/resources?scope=standalone"],
  ["work-mefarshim-fr", "/fr/library/W0040-mishnah-berachos?ref=1:1"], ["work-mefarshim-es", "/es/library/W0040-mishnah-berachos?ref=1:1"],
] : [
  ["home", "/en/library"], ["home-he", "/he/library"],
  ["work-bavli", "/en/library/S-W1-talmud-bavli-berachos?ref=2a"], ["work-bavli-he", "/he/library/S-W1-talmud-bavli-berachos?ref=2a"],
  ["work-mefarshim", "/en/library/S-W8-synthetic-mishnah?ref=2:1"], ["work-mefarshim-he", "/he/library/S-W8-synthetic-mishnah?ref=2:1"],
  ["pathway", "/en/library/pathway/S-P1"], ["pathway-he", "/he/library/pathway/S-P1"],
];
const files = [];
try {
  for (const [w, label] of [[1280, "desktop"], [390, "mobile"], ...(REAL ? [[320, "narrow"]] : [])]) {
    for (const [name, path] of pages) {
      await s.resize(w, 900);
      await s.goto(path);
      await s.waitFor("document.querySelector('main') && document.body.innerText.length > 200", 120000);
      await new Promise((r) => setTimeout(r, 900));
      const h = Math.min(4000, await s.eval("document.documentElement.scrollHeight"));
      await s.resize(w, h);
      await new Promise((r) => setTimeout(r, 400));
      const r = await s.send("Page.captureScreenshot", {format: "png"});
      const file = `${name}-${label}.png`;
      writeFileSync(join(out, file), Buffer.from(r.result.data, "base64"));
      files.push(file);
    }
  }
  console.log(files.length + " screenshots written to " + out);
} finally { await s.close(); }
