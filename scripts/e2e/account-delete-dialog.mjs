// Real-browser check of the self-delete dialog and the study history screen, against a disposable LOCAL Supabase stack
// and an app started with ACCOUNT_SELF_DELETE_ENABLED=true. Synthetic accounts only; loopback only.
//   supabase status -o json | PUPPETEER_DIR=<folder with node_modules/puppeteer-core> CHROME_PATH=<chrome> node scripts/e2e/account-delete-dialog.mjs
import { createServerClient } from "@supabase/ssr";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isLoopbackUrl, makeRedactor } from "../digest-check-support.mjs";

const config = JSON.parse(readFileSync(0, "utf8").replace(/^﻿/, ""));
const url = config.API_URL, service = config.SERVICE_ROLE_KEY, anon = config.ANON_KEY;
const app = process.env.DELETE_APP_URL ?? "http://127.0.0.1:35419";
const redact = makeRedactor([service, anon]);
if (!isLoopbackUrl(url) || !isLoopbackUrl(app) || !anon || !service) { console.error("Refusing to run: not a loopback stack"); process.exit(2); }

const require = createRequire(path.join(process.env.PUPPETEER_DIR, "x.js"));
const puppeteer = (await import(pathToFileURL(require.resolve("puppeteer-core")).href)).default;
const messages = JSON.parse(readFileSync(new URL("../../messages/en.json", import.meta.url), "utf8"));
const D = messages.DeleteAccount, H = messages.StudyHistory, A = messages.Admin;

async function api(p, method, body, { token = service, key = service, prefer } = {}) {
  const res = await fetch(url + p, { method, redirect: "error", signal: AbortSignal.timeout(20000),
    headers: { apikey: key, Authorization: "Bearer " + token, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${p.split("?")[0]} answered HTTP ${res.status}: ${JSON.stringify(data)?.slice(0, 200)}`);
  return data;
}
const password = randomUUID() + "Aa9!";
async function member(name, extra = {}) {
  const email = randomUUID() + "@example.invalid";
  const account = await api("/auth/v1/admin/users", "POST", { email, password, email_confirm: true, user_metadata: { age_confirmed: true } });
  await api("/rest/v1/profiles?id=eq." + account.id, "PATCH", { name, is_active: true, is_looking: true, languages: ["en"], preference: "both", topics: ["chumash"], ...extra });
  return { id: account.id, email, name };
}
async function cookiesFor(m) {
  const session = await api("/auth/v1/token?grant_type=password", "POST", { email: m.email, password }, { token: anon, key: anon });
  const jar = new Map();
  const c = createServerClient(url, anon, { cookies: { getAll: () => Array.from(jar, ([name, value]) => ({ name, value })), setAll: (v) => v.forEach(({ name, value }) => jar.set(name, value)) } });
  const { error } = await c.auth.setSession(session);
  if (error || !jar.size) throw new Error("could not sign in");
  return Array.from(jar, ([name, value]) => ({ name, value, url: app }));
}

const results = [];
const check = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : "  [" + redact(String(detail)).slice(0, 200) + "]"}`); if (!ok) console.log(`::error::${name} [${redact(String(detail)).slice(0, 300).replace(/\n/g, " ")}]`); };
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Each person gets their own browser context so one sign-in never leaks into another page.
async function pageFor(m) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1100, height: 900 });
  await page.setCookie(...(await cookiesFor(m)));
  return page;
}
const clickText = (page, text) => page.evaluate((t) => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === t); if (!b) return false; b.click(); return true; }, text);
const buttonState = (page, text) => page.evaluate((t) => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === t); return b ? (b.disabled ? "disabled" : "enabled") : "missing"; }, text);

try {
  // The study history screen: a member whose study partner left sees the preserved line, and nothing identifying.
  const stayer = await member("Synthetic Stayer");
  const leaver = await member("Synthetic Leaver");
  const [req] = await api("/rest/v1/connect_requests", "POST", { requester_id: leaver.id, recipient_id: stayer.id, status: "accepted" }, { prefer: "return=representation" });
  await api("/rest/v1/study_sessions", "POST", { connect_request_id: req.id, proposed_by: leaver.id, scheduled_at: new Date(Date.now() - 4 * 86400000).toISOString(), status: "confirmed", note: "PRIVATE NOTE" });
  const empty = await pageFor(stayer);
  await empty.goto(app + "/en/profile/history", { waitUntil: "networkidle0" });
  let text = await empty.evaluate(() => document.body.innerText);
  check("history screen, nothing preserved yet: shows the approved title, explanation and empty state", text.includes(H.title) && text.includes(H.intro) && text.includes(H.empty), text.slice(0, 160));
  const gone = await pageFor(leaver);
  await gone.goto(app + "/en/profile", { waitUntil: "networkidle0" });
  check("the delete card is on the profile page while the switch is on", (await gone.evaluate(() => document.body.innerText)).includes(D.open));
  check("delete: the first click only opens the explanation (nothing deleted yet)", await clickText(gone, D.open) && (await gone.evaluate((t) => document.body.innerText.includes(t), D.former)));
  check("delete: the explanation carries the approved text and a link to the Privacy Policy", await gone.evaluate((t) => { const sec = document.querySelector("#sec-delete"); return !!sec && sec.innerText.includes(t.retained.split("<")[0].trim()) && [...sec.querySelectorAll("a")].some((a) => a.getAttribute("href")?.endsWith("/privacy")); }, D));
  check("delete: the final button starts disabled", (await buttonState(gone, D.confirm)) === "disabled");
  await gone.type('#sec-delete input[type="email"]', "not-my-email@example.invalid");
  check("delete: a wrong email keeps it disabled", (await buttonState(gone, D.confirm)) === "disabled");
  await gone.click('#sec-delete input[type="email"]');
  await gone.keyboard.down("Control");
  await gone.keyboard.press("KeyA");
  await gone.keyboard.up("Control");
  await gone.keyboard.press("Backspace");
  await gone.type('#sec-delete input[type="email"]', leaver.email);
  check("delete: the exact account email enables it", (await buttonState(gone, D.confirm)) === "enabled");
  check("delete: Cancel closes the form and deletes nothing", await clickText(gone, D.cancel) && (await buttonState(gone, D.confirm)) === "missing" && (await api("/rest/v1/profiles?id=eq." + leaver.id + "&select=id", "GET")).length === 1);
  await clickText(gone, D.open);
  await gone.type('#sec-delete input[type="email"]', leaver.email);
  await clickText(gone, D.confirm);
  for (let i = 0; i < 30; i++) { if (!(await api("/rest/v1/profiles?id=eq." + leaver.id + "&select=id", "GET")).length) break; await sleep(500); }
  check("delete: confirming removes the account and leaves the page", !(await api("/rest/v1/profiles?id=eq." + leaver.id + "&select=id", "GET")).length);
  await sleep(1500);
  check("delete: the browser is taken away from the profile page", !gone.url().includes("/profile"), gone.url());

  await empty.goto(app + "/en/profile/history", { waitUntil: "networkidle0" });
  text = await empty.evaluate(() => document.body.innerText);
  check("history screen after the partner left: shows the preserved session and no name or note", text.includes(H.session) && !text.includes("Synthetic Leaver") && !text.includes("PRIVATE NOTE") && !text.includes(H.empty), text.slice(0, 200));
  await empty.goto(app + "/en/profile", { waitUntil: "networkidle0" });
  const link = await empty.evaluate((t) => [...document.querySelectorAll("a")].some((a) => a.textContent.trim() === t), H.title);
  check("the profile page now links to the history screen", link);

  // Admin evidence: after a reporter leaves, the administrator still sees the kept conversation and the kept name label.
  const adminUser = await member("Synthetic Admin Viewer", { is_admin: true });
  const reporter = await member("Synthetic Evidence Reporter");
  const reported = await member("Synthetic Evidence Reported");
  const [thread] = await api("/rest/v1/connect_requests", "POST", { requester_id: reporter.id, recipient_id: reported.id, status: "accepted" }, { prefer: "return=representation" });
  await api("/rest/v1/messages", "POST", { connect_request_id: thread.id, sender_id: reported.id, body: "synthetic evidence line one" });
  await api("/rest/v1/messages", "POST", { connect_request_id: thread.id, sender_id: reporter.id, body: "synthetic evidence line two" });
  await api("/rest/v1/reports", "POST", { reporter_id: reporter.id, reported_id: reported.id, reason: "synthetic evidence check", connect_request_id: thread.id });
  await api("/auth/v1/admin/users/" + reporter.id, "DELETE");
  const adminPage = await pageFor(adminUser);
  await adminPage.goto(app + "/en/admin/reports", { waitUntil: "networkidle0" });
  await adminPage.evaluate((t) => { const s = [...document.querySelectorAll("summary")].find((x) => x.textContent.trim() === t); if (s) s.click(); }, A.evidenceTitle);
  text = await adminPage.evaluate(() => document.body.innerText);
  check("admin reports page: shows the approved evidence heading", text.includes(A.evidenceTitle) && A.evidenceTitle === "Preserved conversation evidence", text.slice(0, 200));
  check("admin reports page: shows the preserved messages and the kept name label of the reporter who left", text.includes("synthetic evidence line one") && text.includes("synthetic evidence line two") && text.toLowerCase().includes("synthetic evidence reporter"), text.slice(0, 300));

  const anonPage = await (await browser.createBrowserContext()).newPage();
  const res = await anonPage.goto(app + "/en/profile/history", { waitUntil: "networkidle0" });
  check("history screen, signed out: goes to sign-in", anonPage.url().includes("/login"), anonPage.url() + " " + res?.status());
} catch (e) {
  check("ran to completion", false, e.message);
} finally {
  await browser.close();
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed} of ${results.length} browser checks passed`);
process.exit(failed ? 1 : 0);
