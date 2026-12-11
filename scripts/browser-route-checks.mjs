// Route checks over real HTTP against the local dev server: generated work links, hyphenated IDs (S-W1), canonical redirects
// that keep reference queries, and fail-closed 404s (never 500) for malformed or unknown identifiers.
//   node scripts/browser-route-checks.mjs [--private-catalogue]
import {openSession} from "./browser-harness.mjs";
const REAL = process.argv[2] === "--private-catalogue";
const s = await openSession({projection: REAL ? "keep" : "hide", port: REAL ? 3117 : 3118, debugPort: REAL ? 9337 : 9338});
if (!s) { console.log("SKIP: no Edge or Chrome found"); process.exit(0); }
let failed = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "ok   " : "FAIL ") + name + (extra ? " :: " + extra : "")); if (!ok) failed++; };
const get = (p, manual = false) => fetch(s.base + p, {redirect: manual ? "manual" : "follow"});
try {
  const work = REAL ? {id: "W0041", slug: "W0041-talmud-bavli-brachos", ref: "2a", word: "2a"} : {id: "S-W1", slug: "S-W1-talmud-bavli-berachos", ref: "2a", word: "2a"};
  for (const loc of ["en", "he", "fr", "es"]) {
    let r = await get(`/${loc}/library/${work.slug}?ref=${work.ref}`);
    const html = await r.text();
    check(`${loc}: canonical work URL with reference returns 200 and shows the reference`, r.status === 200 && html.includes(work.word), String(r.status));
    r = await get(`/${loc}/library/${work.id}?ref=${work.ref}&format=text`, true);
    const loc2 = r.headers.get("location") ?? "";
    check(`${loc}: bare ID redirects permanently to the canonical URL and keeps ref and format`, [307, 308].includes(r.status) && loc2.includes(work.slug) && loc2.includes("ref=2a") && loc2.includes("format=text"), `${r.status} ${loc2}`);
    r = await get(`/${loc}/library/${work.id}-an-old-title?ref=${work.ref}`, true);
    check(`${loc}: a wrong slug after the right ID redirects to canonical`, [307, 308].includes(r.status) && (r.headers.get("location") ?? "").includes(work.slug), String(r.status));
    for (const bad of [REAL ? "W" : "S", REAL ? "W0041x" : "S-W1x", REAL ? "W9999-x" : "S-W999-x", "%E0%A4%A", "nope", REAL ? "w0041-talmud" : "s-w1-talmud"]) {
      r = await get(`/${loc}/library/${bad}`);
      check(`${loc}: invalid identifier ${bad} fails closed (404, or 400 from the framework for broken percent-encoding; never 200 or 5xx)`, r.status === 404 || (bad.startsWith("%") && r.status === 400), String(r.status));
    }
    r = await get(`/${loc}/library/pathway/%E0%A4%A`); check(`${loc}: malformed pathway id is rejected (404/400), not 500`, r.status === 404 || r.status === 400, String(r.status));
    r = await get(`/${loc}/library/subject/%E0%A4%A`); check(`${loc}: malformed subject is rejected (404/400), not 500`, r.status === 404 || r.status === 400, String(r.status));
    // Every work link the home page and the browse page actually generate must resolve.
    const home = await (await get(`/${loc}/library`)).text();
    const subjects = [...new Set([...home.matchAll(/href="(\/[a-z]{2}\/library\/subject\/[^"#?]+)"/g)].map((m) => m[1]))].slice(0, 3);
    for (const path of [`/${loc}/library`, `/${loc}/library/resources`, `/${loc}/library?q=Berachos`, ...subjects]) {
      const page = await (await get(path)).text();
      const links = [...new Set([...page.matchAll(/href="(\/[a-z]{2}\/library\/(?!resources|pathway|subject)[^"#?]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&")))];
      let bad = [];
      for (const l of links) { const x = await get(l); if (x.status !== 200) bad.push(l + " " + x.status); }
      check(`${loc}: ${links.length} generated work links on ${path.replace(`/${loc}`, "") || "/"} all return 200`, bad.length === 0 && (path.endsWith("resources") || path === `/${loc}/library` || links.length > 0) && (!path.includes("q=Berachos") || links.some((l) => l.includes(work.slug))), JSON.stringify(bad.slice(0, 3)));
    }
  }
} finally { await s.close(); }
console.log(failed ? `FAIL: ${failed}` : "PASS");
if (failed) process.exitCode = 1;
