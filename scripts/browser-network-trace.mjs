// Developer-run network trace: browse the library (private catalogue, local dev server only) and list every request host.
// Passes only if every request goes to the local server. This is developer evidence, not independent verification.
import {openSession} from "./browser-harness.mjs";
const s = await openSession({projection: "keep", port: 3115, debugPort: 9335});
if (!s) { console.log("SKIP: no Edge or Chrome found"); process.exit(0); }
const pages = ["/en/library", "/he/library", "/en/library/W0041-talmud-bavli-berachos?ref=2a", "/en/library/W0040-mishnah-berachos?ref=1:1",
  "/he/library/W0040-mishnah-berachos?ref=1:1", "/en/library/W0209-mekhilta-derabbi-yishmael", "/en/library?q=Tanach+Project", "/en/library/subject/gemara", "/en/library/resources", "/en/library/resources?scope=standalone", "/fr/library/resources?scope=standalone", "/he/library/resources?format=audio", "/fr/library", "/es/library/W0040-mishnah-berachos?ref=1:1"];
const hosts = new Map(); let bad = 0;
try {
  for (const w of [1280, 390]) for (const p of pages) {
    await s.resize(w, 900); await s.goto(p);
    await s.waitFor("document.querySelector('main') && document.body.innerText.length > 100", 120000);
    await new Promise((r) => setTimeout(r, 1500));
    for (const e of s.events) if (e.method === "Network.requestWillBeSent") {
      const u = new URL(e.params.request.url);
      if (u.protocol === "data:" || u.protocol === "blob:") continue;
      hosts.set(u.host, (hosts.get(u.host) ?? 0) + 1);
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(u.host)) { bad++; console.log("NON-LOCAL REQUEST on " + p + ": " + u.host); }
    }
  }
  console.log("hosts contacted: " + JSON.stringify(Object.fromEntries(hosts)));
  console.log(bad === 0 ? `PASS: ${pages.length * 2} page loads, every request local` : `FAIL: ${bad} non-local requests`);
  if (bad) process.exitCode = 1;
} finally { await s.close(); }
