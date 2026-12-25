// Plan task notes: type, save, reload, edit, clear, and privacy, through the real screens. The database is migration 0089
// running in the local bridge (supabase-bridge.mjs). Needs a dev server started with LEARNING_CENTER=1 LEARNING_PLANS=1
// and Supabase pointed at the bridge. Synthetic accounts only.
//   PUPPETEER_DIR=<folder with node_modules/puppeteer-core> node scripts/e2e/plan-notes-e2e.mjs [appPort] [bridgePort]
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(path.join(process.env.PUPPETEER_DIR, "x.js"));
const puppeteer = (await import(pathToFileURL(require.resolve("puppeteer-core")).href)).default;
const APP = `http://localhost:${process.argv[2] ?? 3130}`;
const DB = `http://127.0.0.1:${process.argv[3] ?? 54998}`;
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const L = JSON.parse(readFileSync(new URL("../../messages/en.json", import.meta.url), "utf8"));

const sql = (q) => fetch(`${DB}/__ctl/sql`, { method: "POST", body: JSON.stringify({ sql: q }) }).then((r) => r.json());
const notes = async () => (await sql("select note from public.learning_plan_items order by position")).map((r) => r.note);
let failed = 0;
const check = (name, ok, detail = "") => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `  [${detail}]`}`); };

await fetch(`${DB}/__ctl/reset`, { method: "POST" });
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
async function member(token) {
  const context = await browser.createBrowserContext();
  const session = { access_token: token, refresh_token: "r", token_type: "bearer", expires_in: 999999, expires_at: Math.floor(Date.now() / 1000) + 999999, user: { id: "x", aud: "authenticated", role: "authenticated" } };
  await context.setCookie({ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), domain: "localhost", path: "/" });
  const page = await context.newPage();
  await page.setViewport({ width: 390, height: 844 });
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  return page;
}
const go = async (page, p) => (await page.goto(APP + p, { waitUntil: "networkidle0", timeout: 180000 })).status();
const text = (page) => page.evaluate(() => document.body.innerText);
const press = async (page, label) => {
  await page.waitForFunction((label) => [...document.querySelectorAll("button, summary")].some((e) => e.textContent.trim() === label && !e.disabled), { timeout: 60000 }, label);
  await page.evaluate((label) => [...document.querySelectorAll("button, summary")].find((e) => e.textContent.trim() === label && !e.disabled).click(), label);
};
const box = `textarea[aria-label="${L.Learning.noteLabel}"]`;
const setNote = async (page, value) => {
  await press(page, L.Learning.noteLabel);
  await page.click(box, { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.$eval(box, (el) => el.select());
  await page.keyboard.press("Backspace");
  if (value) await page.type(box, value);
};
const saveAndOpen = async (page) => {
  await press(page, L.Plans.review);
  await press(page, L.Plans.save);
  await page.waitForFunction(() => /\/learning\/plans\/[0-9a-f-]{36}$/.test(location.pathname), { timeout: 120000 });
};

const FIRST = "Review Rashi first.\nהערה בעברית";
const SECOND = "Changed note: start at the Mishnah.";

const a = await member("token-a");
await go(a, "/en/learning/plans/new");
await a.type("#pl-title", "Note test plan");
await a.type("#pl-search", "Berachos");
await press(a, L.Plans.add);
await setNote(a, FIRST);
await press(a, L.Plans.review);
check("review step shows the note", (await text(a)).includes("Review Rashi first."));
await press(a, L.Plans.back);
await saveAndOpen(a);
const url = new URL(a.url()).pathname;
check("note stored", (await notes())[0] === FIRST, JSON.stringify(await notes()));
await a.reload({ waitUntil: "networkidle0" });
check("note visible on the plan after reload", (await text(a)).includes("Review Rashi first.") && (await text(a)).includes("הערה בעברית"));

await go(a, `${url}/edit`);
check("edit page preloads the saved note", (await a.$eval(box, (el) => el.value)) === FIRST);
await setNote(a, SECOND);
await saveAndOpen(a);
await a.reload({ waitUntil: "networkidle0" });
check("edited note visible after reload", (await text(a)).includes(SECOND) && !(await text(a)).includes("Review Rashi first."));

const b = await member("token-b");
const status = await go(b, url);
check("another member cannot see the plan or note", !(await text(b)).includes(SECOND), `status ${status}`);

await go(a, `${url}/edit`);
await setNote(a, "");
await saveAndOpen(a);
await a.reload({ waitUntil: "networkidle0" });
check("cleared note is gone after reload", !(await text(a)).includes(SECOND) && (await notes())[0] === "", JSON.stringify(await notes()));
check("no page errors", a.errors.length === 0, a.errors.join(" | "));

await browser.close();
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);
