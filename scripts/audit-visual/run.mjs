#!/usr/bin/env node
// Automated visual audit: `npm run audit:visual -- [options]`. See README.md. Local, synthetic data only; never contacts Supabase, Vercel or any external host.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PAGES, VIEWPORTS, variantsFor, CHANGE_MAP } from "./pages.mjs";
import { FLOWS } from "./flows.mjs";
import { sessionCookie } from "./fixtures.mjs";
import { zipDir } from "./zip.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const args = (() => { const o = {}; const a = process.argv.slice(2); for (let i = 0; i < a.length; i++) { if (!a[i].startsWith("--")) continue; const k = a[i].slice(2); const n = a[i + 1]; if (n === undefined || n.startsWith("--")) o[k] = true; else { o[k] = n; i++; } } return o; })();
if (args.help) { console.log(fs.readFileSync(path.join(HERE, "README.md"), "utf8").split("\n## Options")[1]?.split("\n## ")[0] ?? "see README.md"); process.exit(0); }
const MODE = args.mode || (args.pages || args.changed ? "incremental" : "full");
const PORT = Number(args.port || 3210), FAKE_PORT = Number(args["fake-port"] || 54321);
const BASE = (args["base-url"] || `http://localhost:${PORT}`).replace(/\/$/, "");
const EXTERNAL = !!args["base-url"] && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(BASE);
const EVIDENCE = args.evidence || (EXTERNAL ? "preview" : "local");
const EXT = args.png ? "png" : "jpg";
const git = (a) => spawnSync("git", a, { cwd: ROOT, encoding: "utf8" }).stdout.trim();
const SHA = git(["rev-parse", "HEAD"]), BRANCH = git(["rev-parse", "--abbrev-ref", "HEAD"]), DIRTY = git(["status", "--porcelain"]).split("\n").filter((l) => l && !/audit-output/.test(l)).length;
const STAMP = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13);
const LABEL = args.label || `${MODE}-${SHA.slice(0, 7)}-${STAMP}`;
const OUT = path.resolve(args.out || path.join(ROOT, "audit-output", LABEL));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- dependencies resolved lazily so the repo needs no new package
async function loadPlaywright() {
  for (const spec of [process.env.PLAYWRIGHT_PATH, "playwright", "playwright-core", "/opt/node-tools/node_modules/playwright/index.js"].filter(Boolean)) {
    try { const m = await import(spec.startsWith("/") ? pathToFileURL(spec).href : spec); return m.chromium ? m : m.default; } catch {}
  }
  throw new Error("Playwright not found. Install it (npm i -D playwright && npx playwright install chromium) or set PLAYWRIGHT_PATH.");
}
function findAxe() {
  for (const p of [process.env.AXE_PATH, () => createRequire(path.join(ROOT, "x.js")).resolve("axe-core/axe.min.js"), "/home/user/axe/node_modules/axe-core/axe.min.js"]) {
    try { const f = typeof p === "function" ? p() : p; if (f && fs.existsSync(f)) return f; } catch {}
  }
  return null;
}

// ---- selection
function selectPages() {
  let pages = PAGES;
  if (args.pages) { const want = String(args.pages).split(","); pages = PAGES.filter((p) => want.some((w) => p.id === w || p.id.startsWith(w))); }
  else if (args.changed || MODE === "incremental") {
    const since = typeof args.since === "string" ? args.since : "origin/release-next";
    const files = git(["diff", "--name-only", `${since}...HEAD`]).split("\n").concat(git(["diff", "--name-only"]).split("\n")).filter(Boolean);
    const hit = new Set(); let all = false;
    for (const f of files) for (const [re, pre] of CHANGE_MAP) if (re.test(f)) { if (pre[0] === "*") all = true; else pre.forEach((x) => hit.add(x)); }
    pages = PAGES.filter((p) => all ? p.key : [...hit].some((h) => p.id.startsWith(h)));
    // regression guard: always include the home page, member browse and the library home at baseline size
    for (const g of ["PUB-HOME", "BRW-LIST", "LIB-HOME"]) { const p = PAGES.find((x) => x.id === g); if (p && !pages.includes(p)) pages = [...pages, { ...p, key: false, regression: true }]; }
    console.log(`incremental: ${files.length} changed files since ${since} -> ${pages.length} pages`);
  }
  return pages;
}

// ---- server lifecycle (only when no --base-url)
const procs = [];
function start(cmd, a, env, name) { const p = spawn(cmd, a, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32", shell: false }); p.stdout.on("data", () => {}); p.stderr.on("data", () => {}); procs.push(p); p.name = name; return p; }
async function waitFor(url, ms = 120000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const r = await fetch(url); if (r.status < 500) return true; } catch {} await sleep(500); } return false; }
const stopAll = () => { for (const p of procs) { try { process.platform === "win32" ? spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"]) : process.kill(-p.pid, "SIGTERM"); } catch {} } };
process.on("exit", stopAll); process.on("SIGINT", () => { stopAll(); process.exit(130); });
const APP_ENV = { NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${FAKE_PORT}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "audit-anon-key", SUPABASE_SERVICE_ROLE_KEY: "audit-service-key", NEXT_PUBLIC_SITE_URL: BASE, LEARNING_CENTER: "1", LEARNING_PLANS: "1", NEXT_TELEMETRY_DISABLED: "1" };
async function bringUp() {
  if (args["base-url"]) { console.log("using existing server", BASE, `(evidence: ${EVIDENCE})`); return; }
  start(process.execPath, [path.join(HERE, "fake-supabase.mjs")], { FAKE_SUPABASE_PORT: String(FAKE_PORT) }, "fake-supabase");
  if (!(await waitFor(`http://127.0.0.1:${FAKE_PORT}/auth/v1/user`, 15000))) throw new Error("fake Supabase did not start (port in use?)");
  const marker = path.join(ROOT, ".next", "audit-visual-build.json");
  const want = JSON.stringify({ sha: SHA, dirty: DIRTY, base: BASE });
  if (!(args["reuse-build"] && fs.existsSync(marker) && fs.readFileSync(marker, "utf8") === want)) {
    console.log("building with synthetic env (local, no Vercel)…");
    const b = spawnSync("npm", ["run", "build"], { cwd: ROOT, env: { ...process.env, ...APP_ENV }, stdio: "inherit", shell: process.platform === "win32" });
    if (b.status !== 0) throw new Error("build failed");
    fs.writeFileSync(marker, want);
  }
  start(process.execPath, [path.join(ROOT, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT)], APP_ENV, "next");
  if (!(await waitFor(`${BASE}/en/about`))) throw new Error("app did not start");
}

// ---- helpers in the browser
const ANIM_OFF = "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}";
async function newContext(browser, { user, vp, theme = "light" }) {
  const v = VIEWPORTS[vp];
  const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, deviceScaleFactor: 1, isMobile: !!v.mobile, hasTouch: !!v.mobile, colorScheme: theme, reducedMotion: "reduce", timezoneId: "America/New_York", locale: "en-US", acceptDownloads: false });
  if (user !== "anon") await ctx.addCookies(sessionCookie(user, new URL(BASE).hostname));
  try { await ctx.clock.setFixedTime(new Date("2026-12-23T15:00:00Z")); } catch {}
  let blocked = 0;
  await ctx.route("**/*", (r) => { const u = new URL(r.request().url()); if (/^(localhost|127\.0\.0\.1)$/.test(u.hostname) || u.protocol === "data:" || u.protocol === "blob:") return r.continue(); blocked++; return r.abort("blockedbyclient"); });
  ctx.blockedCount = () => blocked;
  return ctx;
}
const METRICS = () => {
  const de = document.documentElement;
  const unnamed = [...document.querySelectorAll("button,a[href],input:not([type=hidden]),select,textarea")].filter((e) => e.getClientRects().length > 0 && !e.hidden).filter((e) => { const t = (e.getAttribute("aria-label") || e.textContent || e.getAttribute("title") || e.getAttribute("alt") || "").trim(); const lab = e.labels?.length || e.getAttribute("aria-labelledby") || e.querySelector("img[alt],svg[aria-label],svg title"); return !t && !lab && !e.getAttribute("placeholder"); }).map((e) => e.outerHTML.slice(0, 100)).slice(0, 5);
  const bad = [...document.querySelectorAll("img")].filter((i) => i.complete && i.naturalWidth === 0 && i.src && !/^https?:\/\/(?!localhost)/.test(i.src)).map((i) => i.src.slice(-60));
  const raw = (document.body.innerText.match(/\b[A-Z][A-Za-z]{2,}\.[a-z][A-Za-z0-9]{2,}\b/g) || []).filter((s) => !/\.(com|org|net|il|ac|io|js|md)$/i.test(s)).slice(0, 5);
  return { lang: de.lang, dir: de.dir, h1: document.querySelectorAll("h1").length, overflowX: de.scrollWidth - de.clientWidth, height: Math.max(de.scrollHeight, document.body.scrollHeight), title: document.title, unnamed, brokenImages: bad, rawMessageKeys: raw, textLength: document.body.innerText.length };
};
async function runAxe(page, axeFile) {
  if (!axeFile) return null;
  try {
    await page.addScriptTag({ path: axeFile });
    return await page.evaluate(async () => { const r = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"], resultTypes: ["violations"] }); return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, example: v.nodes[0]?.target?.join(" ").slice(0, 120), html: v.nodes[0]?.html?.slice(0, 160) })); });
  } catch (e) { return [{ id: "axe-error", impact: "n/a", help: String(e).slice(0, 100), nodes: 0 }]; }
}
async function settle(page) { await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {}); await page.addStyleTag({ content: ANIM_OFF }).catch(() => {}); await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } window.scrollTo(0, 0); }).catch(() => {}); await page.waitForTimeout(250); }
async function imgWork(helper, fn, payload) { return helper.evaluate(fn, payload); }
const THUMB = async ({ b64, w, h }) => { const img = new Image(); img.src = "data:image/jpeg;base64," + b64; await img.decode().catch(() => {}); const s = w / img.width; const c = document.createElement("canvas"); c.width = w; c.height = Math.min(h, Math.round(img.height * s)); c.getContext("2d").drawImage(img, 0, 0, img.width * s, img.height * s); return c.toDataURL("image/jpeg", 0.72).split(",")[1]; };
const DIFF = async ({ a, b, mime }) => { const load = async (x) => { const i = new Image(); i.src = `data:${mime};base64,` + x; await i.decode(); return i; }; const A = await load(a), B = await load(b); const W = Math.max(A.width, B.width), H = Math.max(A.height, B.height); const mk = (i) => { const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.drawImage(i, 0, 0); return x.getImageData(0, 0, W, H); }; const da = mk(A), db = mk(B); const out = new ImageData(W, H); let changed = 0; for (let i = 0; i < da.data.length; i += 4) { const d = Math.abs(da.data[i] - db.data[i]) + Math.abs(da.data[i + 1] - db.data[i + 1]) + Math.abs(da.data[i + 2] - db.data[i + 2]); if (d > 60) { changed++; out.data[i] = 255; out.data[i + 1] = 0; out.data[i + 2] = 80; out.data[i + 3] = 255; } else { out.data[i] = out.data[i + 1] = out.data[i + 2] = 255 - (255 - (da.data[i] + da.data[i + 1] + da.data[i + 2]) / 3) * 0.25; out.data[i + 3] = 255; } } const ratio = changed / (W * H); const gap = 12, cw = A.width + B.width + W + gap * 2, ch = Math.min(H, 1600); const c = document.createElement("canvas"); c.width = cw; c.height = ch; const x = c.getContext("2d"); x.fillStyle = "#888"; x.fillRect(0, 0, cw, ch); x.drawImage(A, 0, 0); x.drawImage(B, A.width + gap, 0); const dc = document.createElement("canvas"); dc.width = W; dc.height = H; dc.getContext("2d").putImageData(out, 0, 0); x.drawImage(dc, A.width + B.width + gap * 2, 0); const sc = Math.min(1, 2400 / cw); const f = document.createElement("canvas"); f.width = Math.round(cw * sc); f.height = Math.round(ch * sc); f.getContext("2d").drawImage(c, 0, 0, f.width, f.height); return { ratio, sizeA: [A.width, A.height], sizeB: [B.width, B.height], img: f.toDataURL("image/jpeg", 0.8).split(",")[1] }; };

// ---- main
(async () => {
  const pw = await loadPlaywright(); const axeFile = args["skip-axe"] ? null : findAxe();
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const d of ["screenshots", "thumbs", "interactions", "comparisons", "reports"]) fs.mkdirSync(path.join(OUT, d), { recursive: true });
  await bringUp();
  const browser = await pw.chromium.launch(process.env.AUDIT_CHANNEL ? { channel: process.env.AUDIT_CHANNEL } : {}); const helperCtx = await browser.newContext(); const helper = await helperCtx.newPage();
  const manifest = []; const t0 = Date.now();
  const thumb = async (buf, id, w = 360) => { const b64 = await helper.evaluate(THUMB, { b64: buf.toString("base64"), w, h: w < 500 ? 520 : 1400 }); fs.writeFileSync(path.join(OUT, "thumbs", id + ".jpg"), Buffer.from(b64, "base64")); };
  const saveShot = async (page, id, dir, full = true) => {
    const file = `${dir}/${id}.${EXT}`;
    const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)).catch(() => 0);
    const truncated = full && h > 12000;
    const buf = await page.screenshot(truncated ? { type: EXT === "png" ? "png" : "jpeg", ...(EXT === "jpg" ? { quality: 80 } : {}), clip: { x: 0, y: 0, width: page.viewportSize().width, height: 12000 }, fullPage: true } : { fullPage: full, type: EXT === "png" ? "png" : "jpeg", ...(EXT === "jpg" ? { quality: 80 } : {}) });
    fs.writeFileSync(path.join(OUT, file), buf);
    if (EXT === "jpg") await thumb(buf, id.replace(/[^\w.-]/g, "_"));
    else { const jb = await page.screenshot({ type: "jpeg", quality: 70, fullPage: false }); fs.writeFileSync(path.join(OUT, "thumbs", id + ".jpg"), jb); }
    return { file, truncated, bytes: buf.length };
  };

  // 1. page captures, grouped by (user, theme, viewport) to reuse contexts
  const pages = selectPages(); const jobs = [];
  for (const p of pages) for (const v of variantsFor(p)) jobs.push({ p, ...v });
  const groups = new Map(); for (const j of jobs) { const k = `${j.p.user}|${j.theme}|${j.vp}`; (groups.get(k) || groups.set(k, []).get(k)).push(j); }
  console.log(`${MODE}: ${pages.length} pages, ${jobs.length} captures, ${FLOWS.length} flows; evidence=${EVIDENCE}`);
  let n = 0;
  for (const [k, list] of groups) {
    const [user, theme, vp] = k.split("|"); const ctx = await newContext(browser, { user, theme, vp }); const page = await ctx.newPage();
    let errs = []; page.on("console", (m) => { if (m.type() === "error") { const u = m.location()?.url || ""; if (/^https?:\/\/(?!localhost|127\.0\.0\.1)/.test(u) || /ERR_BLOCKED_BY_CLIENT/.test(m.text())) return; errs.push(m.text().slice(0, 220)); } });
    page.on("pageerror", (e) => errs.push("pageerror: " + String(e).slice(0, 220)));
    let failedReq = []; page.on("response", (r) => { const u = r.url(); if (r.status() >= 400 && /^https?:\/\/(localhost|127\.0\.0\.1)/.test(u) && !/\/_next\/image/.test(u)) failedReq.push(`${r.status()} ${u.replace(BASE, "").slice(0, 100)}`); });
    for (const j of list) {
      errs = []; failedReq = []; const id = `${j.p.id}.${j.locale}.${j.theme}.${j.vp}`; const url = `${BASE}/${j.locale}${j.p.path === "/" ? "" : j.p.path}`;
      let status = 0, final = ""; try { const r = await page.goto(url, { waitUntil: "load", timeout: 60000 }); status = r?.status() ?? 0; await settle(page); final = page.url().replace(BASE, ""); } catch (e) { errs.push("navigation: " + String(e).slice(0, 140)); }
      const m = await page.evaluate(METRICS).catch(() => ({}));
      const axe = await runAxe(page, axeFile);
      const shot = await saveShot(page, id, "screenshots").catch((e) => { errs.push("screenshot: " + e.message.slice(0, 100)); return {}; });
      const flags = [];
      if (status >= 400 && !/404|DENIED/.test(j.p.id)) flags.push(`http ${status}`);
      if (errs.filter((e) => !(status === 404 && /404/.test(e))).length) flags.push("console/page errors"); if (m.overflowX > 1) flags.push(`horizontal overflow ${m.overflowX}px`); if (m.brokenImages?.length) flags.push("broken images");
      if (m.h1 !== 1 && !/404|DENIED/.test(j.p.id)) flags.push(`h1 count ${m.h1}`); if (m.unnamed?.length) flags.push("unnamed controls"); if (m.rawMessageKeys?.length) flags.push("raw message keys");
      if (j.locale === "he" && m.dir !== "rtl") flags.push("he not rtl"); if (m.lang && m.lang !== j.locale && !/404/.test(j.p.id)) flags.push(`html lang ${m.lang}`);
      const serious = (axe || []).filter((a) => ["serious", "critical"].includes(a.impact)); if (serious.length) flags.push(`axe ${serious.length} serious/critical`);
      if (shot.truncated) flags.push("screenshot truncated at 12000px");
      manifest.push({ id, page: j.p.id, route: `/${j.locale}${j.p.path === "/" ? "" : j.p.path}`, finalRoute: final, status, locale: j.locale, theme: j.theme, viewport: j.vp, size: VIEWPORTS[j.vp], userState: user, evidence: EVIDENCE, commit: SHA, key: !!j.p.key, file: shot.file, thumb: `thumbs/${id.replace(/[^\w.-]/g, "_")}.jpg`, pageHeight: m.height, metrics: m, errors: [...new Set(errs)], failedRequests: [...new Set(failedReq)], axe, flags });
      if (++n % 20 === 0) console.log(`  ${n}/${jobs.length}`);
    }
    await ctx.close();
  }

  // 2. interaction flows
  const flowResults = [];
  const ctl = async (ms) => { if (EXTERNAL || args["base-url"]) return false; try { await fetch(`http://127.0.0.1:${FAKE_PORT}/__ctl?delay=${ms}`); return true; } catch { return false; } };
  const sel = args.flows ? String(args.flows).split(",") : null;
  const flows = FLOWS.filter((f) => !sel || sel.some((s) => f.id.startsWith(s)));
  for (const f of flows) {
    const ctx = await newContext(browser, { user: f.user, vp: f.vp }); const page = await ctx.newPage(); const dialogs = [];
    page.on("dialog", (d) => { dialogs.push(d.message().slice(0, 100)); d.dismiss().catch(() => {}); });
    const consoleErrs = []; page.on("console", (m) => { if (m.type() === "error" && !/ERR_BLOCKED_BY_CLIENT/.test(m.text()) && !/^https?:\/\/(?!localhost|127)/.test(m.location()?.url || "")) consoleErrs.push(m.text().slice(0, 160)); });
    const res = { id: f.id, title: f.title, user: f.user, viewport: f.vp, evidence: EVIDENCE, commit: SHA, steps: [], dialogs, consoleErrors: consoleErrs }; let seq = 0;
    const shot = async (label, step) => { const id = `INT-${f.id}.${String(++seq).padStart(2, "0")}-${label.replace(/\W+/g, "-").toLowerCase()}`; await settle(page).catch(() => {}); const s = await saveShot(page, id, "interactions", false).catch(() => null); if (s) step?.shots.push({ id, file: s.file, thumb: `thumbs/${id}.jpg` }); return id; };
    const t = { page, base: BASE, ctl, expect: (c, msg) => { if (!c) throw new Error("expectation failed: " + msg); else cur?.checks.push(msg); }, skip: (why) => { throw Object.assign(new Error(why), { skipped: true }); } };
    let cur = null;
    const run = async (name, fn) => { const step = { name, status: "pass", detail: "", checks: [], shots: [] }; cur = step; res.steps.push(step); try { await fn(step); } catch (e) { step.status = e.skipped ? "skipped" : "fail"; step.detail = String(e.message || e).split("\n")[0].slice(0, 220); await shot("after-" + (e.skipped ? "skip" : "failure"), step).catch(() => {}); } };
    t.step = (name, fn) => run(name, fn);
    t.ba = (name, action, check) => run(name, async (step) => { await shot(name + "-before", step); await action(); await page.waitForTimeout(350); if (check) await check(); await shot(name + "-after", step); });
    try { if (f.path) { await page.goto(BASE + f.path, { waitUntil: "load", timeout: 60000 }); await settle(page); } await f.run(t); } catch (e) { res.steps.push({ name: "flow setup", status: e.skipped ? "skipped" : "fail", detail: String(e.message).slice(0, 200), checks: [], shots: [] }); }
    res.status = res.steps.some((s) => s.status === "fail") ? "fail" : res.steps.every((s) => s.status === "skipped") ? "skipped" : "pass";
    flowResults.push(res); console.log(`  flow ${f.id}: ${res.status}`); await ctl(0); await ctx.close();
  }

  // 3. comparison with a previous run (before/after across commits)
  const comparisons = [];
  if (args.baseline) {
    const bm = JSON.parse(fs.readFileSync(path.join(args.baseline, "manifest.json"), "utf8")); const prev = new Map(bm.captures.map((c) => [c.id, c]));
    for (const c of manifest) { const old = prev.get(c.id); if (!old) { comparisons.push({ id: c.id, status: "new" }); continue; }
      try { const a = fs.readFileSync(path.join(args.baseline, old.file)), b = fs.readFileSync(path.join(OUT, c.file)); const r = await helper.evaluate(DIFF, { a: a.toString("base64"), b: b.toString("base64"), mime: EXT === "png" ? "image/png" : "image/jpeg" });
        const changed = r.ratio > 0.0005 || r.sizeA[1] !== r.sizeB[1]; if (changed) fs.writeFileSync(path.join(OUT, "comparisons", c.id + ".jpg"), Buffer.from(r.img, "base64"));
        comparisons.push({ id: c.id, status: changed ? "changed" : "same", changedPixels: Number((r.ratio * 100).toFixed(2)), before: r.sizeA, after: r.sizeB, file: changed ? `comparisons/${c.id}.jpg` : null }); } catch (e) { comparisons.push({ id: c.id, status: "error", detail: String(e).slice(0, 100) }); } }
  }
  await browser.close(); stopAll();

  // 4. reports
  const meta = { generated: new Date().toISOString(), mode: MODE, label: LABEL, evidence: EVIDENCE, commit: SHA, branch: BRANCH, uncommittedFiles: DIRTY, baseUrl: BASE, durationSec: Math.round((Date.now() - t0) / 1000), axe: axeFile ? "axe-core (wcag2a/aa, wcag21a/aa, best-practice)" : "NOT RUN (axe-core not installed or --skip-axe)", viewports: VIEWPORTS, fixtures: "scripts/audit-visual/fixtures.mjs (fictional, deterministic)", browser: "Playwright Chromium, reduced motion, animations off, clock fixed 2026-12-23T15:00Z, America/New_York, external hosts blocked" };
  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify({ meta, captures: manifest }, null, 1));
  fs.writeFileSync(path.join(OUT, "interactions.json"), JSON.stringify({ meta, flows: flowResults }, null, 1));
  const a11y = manifest.map((c) => ({ id: c.id, violations: c.axe })).filter((x) => x.violations?.length);
  fs.writeFileSync(path.join(OUT, "reports", "accessibility.json"), JSON.stringify({ meta, note: "Automated rules catch only a subset of accessibility problems; this is not an accessibility conformance claim.", pages: a11y }, null, 1));
  const byRule = {}; for (const x of a11y) for (const v of x.violations) { const r = (byRule[v.id] ||= { impact: v.impact, help: v.help, captures: 0, example: v.example }); r.captures++; }
  fs.writeFileSync(path.join(OUT, "reports", "accessibility.md"), `# Accessibility (automated axe-core, ${EVIDENCE})\n\n${meta.axe}\n\n> Automated rules find only part of the real problems. Keyboard order, screen-reader wording and focus behaviour need human review.\n\n| Rule | Impact | Captures | Help | Example |\n|---|---|---|---|---|\n${Object.entries(byRule).map(([k, v]) => `| ${k} | ${v.impact} | ${v.captures} | ${v.help} | \`${v.example || ""}\` |`).join("\n") || "| none | | | | |"}\n\nNo violations on ${manifest.length - a11y.length} of ${manifest.length} captures.\n`);
  const errRows = manifest.filter((c) => c.errors.length || c.failedRequests.length || c.status >= 400);
  fs.writeFileSync(path.join(OUT, "reports", "browser-errors.json"), JSON.stringify(errRows.map((c) => ({ id: c.id, status: c.status, errors: c.errors, failedRequests: c.failedRequests })), null, 1));
  fs.writeFileSync(path.join(OUT, "reports", "browser-errors.md"), `# Browser errors (${EVIDENCE})\n\nConsole errors, uncaught exceptions and failed same-origin requests while loading each capture. Blocked external hosts are not errors.\n\n${errRows.length ? errRows.map((c) => `- **${c.id}** (HTTP ${c.status}): ${[...c.errors, ...c.failedRequests].join(" · ") || "status only"}`).join("\n") : "None."}\n`);
  const flagged = manifest.filter((c) => c.flags.length);
  const ints = flowResults.flatMap((f) => f.steps.map((s) => ({ f: f.id, ...s })));
  fs.writeFileSync(path.join(OUT, "reports", "interaction-results.md"), `# Interaction results (${EVIDENCE})\n\n${flowResults.map((f) => `## ${f.id} — ${f.title} [${f.status}]\n${f.steps.map((s) => `- ${s.status.toUpperCase()} ${s.name}${s.detail ? " — " + s.detail : ""}${s.checks.length ? " (checked: " + s.checks.join("; ") + ")" : ""}`).join("\n")}`).join("\n\n")}\n`);
  const reg = args.register || process.env.REGISTER_PATH || "/mnt/project-files/master-audit/REGISTER.md";
  const hasReg = fs.existsSync(reg); if (hasReg) fs.copyFileSync(reg, path.join(OUT, "REGISTER.md"));
  const limitations = [
    `Evidence level: **${EVIDENCE}**. ${EVIDENCE === "local" ? "Everything here ran on a local production build against a synthetic fake backend. Nothing is production-verified." : EVIDENCE === "preview" ? "Captured from a hosted preview; not production." : "Captured from production."}`,
    "The fake backend implements only the PostgREST/auth subset the pages use. Writes (send request, accept, save profile, suggest a time) are accepted but NOT persisted, so post-action pages show the unchanged data. Flow results prove controls respond, not that data was saved.",
    "RPC fixtures are static: filtering, counts and admin statistics do not react to input, so filter flows prove the URL/UI changes, not the filtered data.",
    "External resources are blocked: map tiles, chabad.org/sefaria links, remote fonts or images from third parties do not render. The map view shows the control layout only.",
    "No real photos, member data, email, SMS, payments or notifications exist in this environment; photo-dependent layouts use initials/placeholders.",
    "Library pages use the repository's real catalogue (public reference data), not member data.",
    "Hosted-only behaviour (CDN caching, Vercel headers, edge redirects, real OAuth, email delivery) is not covered; see the caching and smoke checks separately.",
    "Not captured: Today's Learning with real calendar data beyond the fixed date 2026-12-23; recurring-seder creation (needs persisted state); the AI Chavrusa flag (off); native apps; kosher-phone/SMS flows; real keyboard-only and screen-reader walkthroughs; print styles; slow-network behaviour.",
    "Landscape and tablet coverage is limited to key pages; other pages are captured at desktop and mobile in English/light only (baseline).",
    "Automated flags (overflow, unnamed controls, axe) are heuristics. A page with no flags may still look wrong; a flag may be a false positive.",
    MODE === "incremental" ? "This is an INCREMENTAL package: only pages affected by changed files plus a regression guard were captured. Absence of a page here does not mean it was checked." : "This is a FULL baseline package for the listed capture matrix.",
    DIRTY ? `The working tree had ${DIRTY} uncommitted file(s) when this ran, so the commit SHA does not fully identify the code.` : "Working tree was clean at the commit SHA.",
    axeFile ? "" : "Accessibility rules were NOT run (axe-core not found).",
  ].filter(Boolean);
  fs.writeFileSync(path.join(OUT, "KNOWN-LIMITATIONS.md"), `# Known limitations and untested areas\n\n${limitations.map((l) => "- " + l).join("\n")}\n`);
  fs.writeFileSync(path.join(OUT, "README.md"), `# Visual audit package ${LABEL}\n\nOpen START-HERE.html. Evidence: ${EVIDENCE}. Commit ${SHA}. Mode ${MODE}.\n\n- screenshots/ full-page captures, thumbs/ thumbnails, interactions/ before/after states, comparisons/ run-to-run diffs\n- manifest.json, interactions.json, reports/, KNOWN-LIMITATIONS.md${hasReg ? ", REGISTER.md" : ""}\n\nScreenshot IDs: <PAGE>.<locale>.<theme>.<viewport> and INT-<FLOW>.<step>-<label>. Quote them in findings.\n\n**This package gives evidence for human/independent judgment. Passing automated checks does not mean any page looks good.**\n`);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const card = (c) => `<figure class="c${c.flags.length ? " flag" : ""}" data-page="${c.page}" data-locale="${c.locale}" data-theme="${c.theme}" data-vp="${c.viewport}" data-user="${c.userState}" data-flag="${c.flags.length ? 1 : 0}"><a href="${c.file}"><img loading="lazy" src="${c.thumb}" alt="${esc(c.id)}"></a><figcaption><b>${esc(c.id)}</b><br>${c.size.width}×${c.size.height} · ${c.userState}${c.status >= 400 ? " · HTTP " + c.status : ""}${c.flags.length ? `<br><span class="fl">⚑ ${esc(c.flags.join("; "))}</span>` : ""}</figcaption></figure>`;
  const byPage = new Map(); for (const c of manifest) (byPage.get(c.page) || byPage.set(c.page, []).get(c.page)).push(c);
  const html = `<!doctype html><meta charset="utf-8"><title>Visual audit ${esc(LABEL)}</title><style>body{font:14px system-ui;margin:0;background:#f4f1ea;color:#1c2330}header{background:#14284b;color:#fff;padding:18px 24px}header h1{margin:0 0 6px;font-size:20px}main{padding:16px 24px;max-width:1700px}.warn{background:#fff3cd;border:1px solid #d9b44a;padding:10px 14px;margin:12px 0;border-radius:6px}.ev{display:inline-block;background:#d9b44a;color:#14284b;font-weight:700;padding:2px 8px;border-radius:4px}h2{border-bottom:2px solid #14284b;padding-bottom:4px;margin-top:28px}h3{margin:18px 0 6px}.grid{display:flex;flex-wrap:wrap;gap:10px}.c{margin:0;width:200px}.c img{width:100%;border:1px solid #bbb;background:#fff;display:block}.c figcaption{font-size:11px;word-break:break-all;margin-top:2px}.flag img{border:2px solid #c0392b}.fl{color:#c0392b}.bar{position:sticky;top:0;background:#fffdf7;padding:8px 0;border-bottom:1px solid #ccc;z-index:5}.bar select,.bar label{margin-right:10px}table{border-collapse:collapse;width:100%;background:#fff}td,th{border:1px solid #ddd;padding:4px 8px;text-align:left;vertical-align:top;font-size:13px}.pass{color:#1a7f37}.fail{color:#c0392b;font-weight:700}.skipped{color:#8a6d00}.ba{display:flex;gap:6px;flex-wrap:wrap}.ba figure{margin:0;width:260px}.ba img{width:100%;border:1px solid #bbb}code{background:#eee;padding:0 3px}</style>
<header><h1>Chavrusa Link — visual audit package</h1><div><span class="ev">${esc(EVIDENCE.toUpperCase())} EVIDENCE</span> · ${esc(MODE)} · commit <code>${SHA.slice(0, 10)}</code> (${esc(BRANCH)}) · ${esc(meta.generated.slice(0, 16))}Z · ${manifest.length} captures, ${flowResults.length} flows</div></header><main>
<div class="warn"><b>How to read this.</b> This package is raw evidence for independent visual and usability judgment. Automated checks passing does <b>not</b> mean a page looks good, is usable or is accepted. Red-bordered captures carry an automated flag (a hint, not a verdict). Read <a href="KNOWN-LIMITATIONS.md">KNOWN-LIMITATIONS.md</a> before drawing conclusions${EVIDENCE !== "production" ? "; nothing here is production-verified" : ""}.</div>
<p>Files: <a href="manifest.json">manifest.json</a> · <a href="interactions.json">interactions.json</a> · <a href="reports/accessibility.md">accessibility</a> · <a href="reports/browser-errors.md">browser errors</a> · <a href="reports/interaction-results.md">interaction results</a> · <a href="KNOWN-LIMITATIONS.md">limitations</a>${hasReg ? ' · <a href="REGISTER.md">master audit register</a>' : ""}</p>
<p><b>${flagged.length}</b> of ${manifest.length} captures carry automated flags · <b>${flowResults.filter((f) => f.status === "fail").length}</b> flows with failed steps · <b>${flowResults.filter((f) => f.status === "skipped").length}</b> skipped · ${a11y.length} captures with axe violations.</p>
<div class="bar"><label>Locale <select id="fl"><option value="">all</option>${["en", "he", "fr", "es"].map((x) => `<option>${x}</option>`).join("")}</select></label><label>Theme <select id="ft"><option value="">all</option><option>light</option><option>dark</option></select></label><label>Viewport <select id="fv"><option value="">all</option>${Object.keys(VIEWPORTS).map((x) => `<option>${x}</option>`).join("")}</select></label><label>User <select id="fu"><option value="">all</option>${["anon", "member", "newbie", "suspended", "admin"].map((x) => `<option>${x}</option>`).join("")}</select></label><label><input type="checkbox" id="ff"> flagged only</label></div>
<h2>Pages</h2>${[...byPage].map(([p, cs]) => `<h3>${esc(p)} <small>${esc(cs[0].route)}</small></h3><div class="grid">${cs.map(card).join("")}</div>`).join("")}
<h2>Interactions (before → after)</h2>${flowResults.map((f) => `<h3>${esc(f.id)} — ${esc(f.title)} <span class="${f.status}">${f.status}</span></h3><table><tr><th>Step</th><th>Result</th><th>Evidence</th></tr>${f.steps.map((s) => `<tr><td>${esc(s.name)}</td><td class="${s.status}">${s.status}${s.detail ? "<br>" + esc(s.detail) : ""}${s.checks.length ? "<br><small>checked: " + esc(s.checks.join("; ")) + "</small>" : ""}</td><td><div class="ba">${s.shots.map((x) => `<figure><a href="${x.file}"><img loading="lazy" src="${x.thumb}"></a><figcaption>${esc(x.id)}</figcaption></figure>`).join("")}</div></td></tr>`).join("")}</table>`).join("")}
${comparisons.length ? `<h2>Changes since baseline</h2><p>${comparisons.filter((c) => c.status === "changed").length} changed, ${comparisons.filter((c) => c.status === "new").length} new, ${comparisons.filter((c) => c.status === "same").length} identical. Each image: before | after | difference (pink).</p><div class="grid">${comparisons.filter((c) => c.status === "changed").map((c) => `<figure class="c" style="width:420px"><a href="${c.file}"><img loading="lazy" src="${c.file}"></a><figcaption><b>${esc(c.id)}</b> ${c.changedPixels}% pixels</figcaption></figure>`).join("")}</div>` : "<h2>Changes since baseline</h2><p>No baseline supplied (run with <code>--baseline &lt;previous package folder&gt;</code>).</p>"}
<h2>Accessibility (automated)</h2><pre>${esc(Object.entries(byRule).map(([k, v]) => `${k} [${v.impact}] on ${v.captures} captures — ${v.help}`).join("\n") || "no axe violations")}</pre>
<h2>Browser errors</h2><pre>${esc(errRows.map((c) => `${c.id}: ${[...c.errors, ...c.failedRequests].join(" | ")}`).join("\n") || "none")}</pre>
<h2>Known limitations</h2><ul>${limitations.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></main>
<script>const q=(i)=>document.getElementById(i);function ap(){const v={l:q('fl').value,t:q('ft').value,v:q('fv').value,u:q('fu').value,f:q('ff').checked};document.querySelectorAll('.c[data-page]').forEach(e=>{e.style.display=(!v.l||e.dataset.locale==v.l)&&(!v.t||e.dataset.theme==v.t)&&(!v.v||e.dataset.vp==v.v)&&(!v.u||e.dataset.user==v.u)&&(!v.f||e.dataset.flag=='1')?'':'none'})}['fl','ft','fv','fu','ff'].forEach(i=>q(i).onchange=ap)</script>`;
  fs.writeFileSync(path.join(OUT, "START-HERE.html"), html);
  const zipPath = args["zip-out"] ? path.resolve(args["zip-out"]) : path.join(path.dirname(OUT), `${LABEL}.zip`);
  if (!args["no-zip"]) { zipDir(OUT, zipPath, `${LABEL}/`); console.log("ZIP:", zipPath, (fs.statSync(zipPath).size / 1e6).toFixed(1) + " MB"); }
  console.log(`done in ${meta.durationSec}s: ${manifest.length} captures (${flagged.length} flagged), flows ${flowResults.filter((f) => f.status === "pass").length} pass / ${flowResults.filter((f) => f.status === "fail").length} fail / ${flowResults.filter((f) => f.status === "skipped").length} skipped. Output: ${OUT}`);
  process.exit(0);
})().catch((e) => { console.error("audit:visual failed:", e.message); stopAll(); process.exit(1); });
