// Scripted browser test (not part of `npm test`): invalid library data shows the error boundary with HTTP 500,
// and after the data is fixed the Retry button recovers the page without a manual reload. Local only.
//   node scripts/browser-error-recovery.mjs [--locale es]
import {openSession} from "./browser-harness.mjs";
const locale = process.argv.includes("--locale") ? process.argv[process.argv.indexOf("--locale") + 1] : "es";
const s = await openSession({projection: "corrupt"});
if (!s) { console.log("SKIP: no Edge or Chrome found"); process.exit(0); }
let failed = null;
try {
  await s.goto(`/${locale}/library`);
  await s.waitFor("!!document.querySelector('[role=alert]')", 60000);
  const shown = await s.eval("document.querySelector('[role=alert]')?.innerText ?? null");
  const leaked = await s.eval("document.body.innerText.includes('insecure.example') || /R0\\d{3}|W0\\d{3}/.test(document.querySelector('[role=alert]')?.innerText ?? '')");
  console.log(`1) invalid data: HTTP ${s.status()}, boundary shown: ${JSON.stringify(shown)}, internals leaked: ${leaked}`);
  if (s.status() !== 500 || !shown || leaked) throw Error("error boundary check failed");
  s.restore();
  console.log("2) data file restored");
  await s.eval("[...document.querySelectorAll('button')].find(b => b.closest('[role=alert]')).click()");
  const ok = await s.waitFor("!document.querySelector('[role=alert]') && !!document.querySelector('main h1')", 30000);
  console.log(`3) after Retry: page recovered without a manual reload: ${ok}`);
  if (!ok) throw Error("retry did not recover the page");
  console.log("PASS (raw checks above)");
} catch (e) { failed = e; console.error("FAIL: " + e.message); }
finally { await s.close(); if (failed) process.exitCode = 1; }
