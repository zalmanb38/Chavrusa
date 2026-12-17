// Opt-in live check (not part of npm test): every chapter's first and last verse of each structure must return text from
// Sefaria, and the verse one past the end must be rejected. Run before each release that touches structures.json:
//   node scripts/verify-structures-live.mjs [--sample]      (--sample: first, middle and last chapter of each work only)
import { readFileSync } from "node:fs";

const S = JSON.parse(readFileSync(new URL("../src/content/library/structures.json", import.meta.url), "utf8"));
const sample = process.argv.includes("--sample");
const jobs = [];
// A sectioned work is checked part by part. A Siman recorded as 0 is absent from the source and is skipped.
const tables = Object.entries(S.works).flatMap(([id, e]) => (e.kind === "sections" ? Object.values(e.sections).map((p) => [id, { ...p, kind: "sections" }]) : [[id, e]]));
for (const [id, e] of tables) {
  if (e.kind === "amud") continue;
  const present = e.chapters.map((n, i) => (n ? i + 1 : 0)).filter(Boolean);
  const picks = [present[0], present[Math.ceil(present.length / 2) - 1], present[present.length - 1]];
  for (const c of sample ? picks : present) {
    const n = e.chapters[c - 1];
    // A one-level part (Tur) has no Se'if to check.
    if (e.levels === 1) jobs.push({ id, ref: `${e.slug}.${c}`, ok: true });
    else jobs.push({ id, ref: `${e.slug}.${c}.1`, ok: true }, { id, ref: `${e.slug}.${c}.${n}`, ok: true }, { id, ref: `${e.slug}.${c}.${n + 1}`, ok: false });
  }
}
// Outcome of one request: "text" (primary text returned), "rejected" (Sefaria explicitly says it has no text for this reference:
// HTTP 404 with an error body, or 200 with an error and no text), or "transient" (429, 5xx, timeout, network, unparsable body).
// A transient outcome is never evidence either way: it is retried, then reported as inconclusive, never as a pass or a mismatch.
export function classify(status, body) {
  if (status === 404 || status === 400) return typeof body?.error === "string" ? "rejected" : "transient";
  if (status !== 200) return "transient";
  if (!body || typeof body !== "object") return "transient";
  const text = body.versions?.[0]?.text;
  const has = Array.isArray(text) ? text.flat(5).some((t) => typeof t === "string" && t.trim()) : typeof text === "string" && text.trim() !== "";
  if (has) return "text";
  return typeof body.error === "string" ? "rejected" : "transient";
}
async function check(j) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(`https://www.sefaria.org/api/v3/texts/${encodeURIComponent(j.ref)}?version=primary`, { headers: { "User-Agent": "library-structure-check" }, signal: ctl.signal });
    let body = null;
    try { body = await r.json(); } catch { /* unparsable: transient */ }
    return classify(r.status, body);
  } catch {
    return "transient";
  } finally {
    clearTimeout(timer);
  }
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  const mismatches = [], inconclusive = [];
  let done = 0;
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      let out = "transient";
      for (let a = 0; a < 4 && out === "transient"; a++) {
        out = await check(j);
        if (out === "transient") await new Promise((r) => setTimeout(r, 1000 * (a + 1)));
      }
      done++;
      if (out === "transient") inconclusive.push(j.ref);
      else if (out !== (j.ok ? "text" : "rejected")) mismatches.push({ ref: j.ref, expected: j.ok ? "text" : "rejected", got: out });
    }
  }));
  console.log(JSON.stringify({ checked: done, confirmed: done - mismatches.length - inconclusive.length, mismatches: mismatches.length, inconclusive: inconclusive.length, mismatchList: mismatches.slice(0, 20), inconclusiveList: inconclusive.slice(0, 20) }, null, 1));
  process.exit(mismatches.length ? 1 : inconclusive.length ? 2 : 0);
}
