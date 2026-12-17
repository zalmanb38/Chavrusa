// Checks the one age-gate exemption, /learning/your-data: an unconfirmed member can download and delete their own
// learning data there and gets nothing else. Also covers signed-out and suspended accounts. Synthetic data only, against
// the local bridge. Run once with the app started with LEARNING_CENTER=1 ("on") and once without it ("off").
//   PUPPETEER_DIR=<folder> node scripts/e2e/learning-data-rights.mjs <on|off> [appPort] [bridgePort]
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(path.join(process.env.PUPPETEER_DIR, "x.js"));
const puppeteer = (await import(pathToFileURL(require.resolve("puppeteer-core")).href)).default;
const MODE = process.argv[2];
if (MODE !== "on" && MODE !== "off") throw new Error("first argument must be on or off");
const ON = MODE === "on";
const APP = `http://localhost:${process.argv[3] ?? 3130}`;
const DB = `http://127.0.0.1:${process.argv[4] ?? 54998}`;
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const LOCALES = ["en", "he", "fr", "es"];
const messages = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(readFileSync(new URL(`../../messages/${l}.json`, import.meta.url), "utf8"))]));

const UID = { "token-a": "00000000-0000-0000-0000-00000000000a", "token-suspended": "00000000-0000-0000-0000-00000000000c", "token-unconfirmed": "00000000-0000-0000-0000-00000000000d" };
const [A, S, U] = Object.values(UID);
const ctl = (p, b) => fetch(`${DB}/__ctl/${p}`, { method: "POST", body: JSON.stringify(b ?? {}) }).then((r) => r.json());
const sql = (q) => ctl("sql", { sql: q });
const state = () => sql("select 'item' as t, user_id as id, item_key as v from public.shelf_items union all select 'settings', id, location from public.learning_settings order by 1, 2, 3").then(JSON.stringify);
/** Everyone under test gets one item and one settings row of their own, as if saved before. */
async function seed() {
  await ctl("reset");
  for (const [i, id] of [A, S, U].entries()) {
    await sql(`insert into public.shelf_items (user_id, item_key, note) values ('${id}', 'work:W000${i + 1}', 'note-of-${id.slice(-1)}')`);
    await sql(`insert into public.learning_settings (id) values ('${id}')`);
  }
  // Switched off means both switches, as in a real rollback.
  if (!ON) await sql("update private.feature_flags set enabled = false");
}
const countFor = async (id) => (await sql(`select (select count(*) from public.shelf_items where user_id = '${id}') + (select count(*) from public.learning_settings where id = '${id}') as n`))[0].n;

const cookieOf = (token) => {
  const session = { access_token: token, refresh_token: "r", token_type: "bearer", expires_in: 999999, expires_at: Math.floor(Date.now() / 1000) + 999999, user: { id: "x", aud: "authenticated", role: "authenticated" } };
  return "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
};
const call = (p, { token, method = "GET", body, origin = APP } = {}) =>
  fetch(APP + p, { method, redirect: "manual", headers: { origin, ...(token ? { cookie: `sb-127-auth-token=${cookieOf(token)}` } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(180000) });
const location = (r) => decodeURIComponent(r.headers.get("location") ?? "");
/** The card itself, not its wording: every page carries all messages for client components. */
const hasCard = (html) => /id="data-h"/.test(html);

let failed = 0, passed = 0;
const check = (name, ok, detail = "") => { ok ? passed++ : failed++; console.log(`${ok ? "PASS" : "FAIL"} [${MODE}] ${name}${ok ? "" : `  [${detail}]`}`); };

const writes = [
  ["POST", "/api/learning/shelf", { key: "work:W0009" }],
  ["PATCH", "/api/learning/shelf", { id: "00000000-0000-0000-0000-000000000000", status: "done" }],
  ["PUT", "/api/learning/settings", { timezone: "UTC", location: "israel", week_starts_on: "sunday" }],
];
/** Every route that creates or changes a record must refuse this caller and leave the database as it was. */
async function refusesWrites(who, token, expected) {
  const before = await state();
  for (const [method, p, body] of writes) {
    const r = await call(p, { token, method, body });
    check(`${who}: ${method} ${p} refused`, expected.includes(r.status), r.status);
  }
  check(`${who}: nothing was created or changed`, (await state()) === before);
}

// ── Unconfirmed member ──
await seed();
for (const l of LOCALES) {
  const r = await call(`/${l}/learning/your-data`, { token: "token-unconfirmed" });
  const html = await r.text();
  check(`unconfirmed ${l}: the data page opens`, r.status === 200 && hasCard(html), `${r.status} ${location(r)}`);
  check(`unconfirmed ${l}: the page offers no tabs or save controls`, !/href="\/[a-z]{2}\/learning\/(shelf|settings)"/.test(html) && !/aria-pressed=/.test(html.slice(html.indexOf("<main"), html.indexOf("</main>"))));
  for (const p of ["/learning", "/learning/shelf", "/learning/settings", "/learning/your-data/x", "/browse", "/requests", "/profile"]) {
    const g = await call(`/${l}${p}`, { token: "token-unconfirmed" });
    check(`unconfirmed ${l}: ${p} still goes to the confirmation screen`, g.status === 307 && location(g).includes(`/${l}/confirm-age`), `${g.status} ${location(g)}`);
  }
}
await refusesWrites("unconfirmed", "token-unconfirmed", ON ? [403] : [404]);
{
  const exp = await call("/api/learning/export", { token: "token-unconfirmed" });
  const data = await exp.json();
  check("unconfirmed: download holds only their own data", exp.status === 200 && data.shelf.length === 1 && data.shelf[0].note === "note-of-d" && !JSON.stringify(data).includes("note-of-a"), `${exp.status} ${JSON.stringify(data.shelf)}`);
  const forged = await call(`/api/learning/export?user_id=${A}&id=${A}`, { token: "token-unconfirmed" });
  check("unconfirmed: naming another account changes nothing", (await forged.json()).shelf[0].note === "note-of-d");
  const cross = await call("/api/learning/data", { token: "token-unconfirmed", method: "DELETE", origin: "https://elsewhere.example" });
  check("unconfirmed: a cross-site delete is refused", cross.status === 403 && (await countFor(U)) === 2, cross.status);
  const del = await call(`/api/learning/data?user_id=${A}`, { token: "token-unconfirmed", method: "DELETE" });
  check("unconfirmed: delete removes their own data", del.status === 200 && (await countFor(U)) === 0, del.status);
  check("unconfirmed: other accounts are untouched", (await countFor(A)) === 2 && (await countFor(S)) === 2);
}

// ── The link follows the tables, not the switch ──
const linkPages = [["token-unconfirmed", "confirm-age"], ["token-unconfirmed", "privacy"], ["token-a", "privacy"], ["token-a", "profile"]];
for (const l of LOCALES) {
  for (const [token, p] of linkPages) {
    const who = token === "token-a" ? "confirmed" : "unconfirmed";
    for (let [mode, tables, shown] of [[undefined, "present", true], ["missing", "missing", false], ["500", "unreadable", true]]) {
      await seed();
      if (mode) await ctl("faults", { faults: [{ match: "/rest/v1/shelf_items", mode, times: 1000 }] });
      const r = await call(`/${l}/${p}`, { token });
      const html = await r.text();
      const linked = new RegExp(`href="/${l}/learning/your-data"`).test(html);
      // The 18+ screen links only once the tables are known to exist, and always offers Contact.
      if (p === "confirm-age") {
        shown = tables === "present";
        check(`${who} ${l} /${p}, tables ${tables}: the Contact link is there`, html.includes(`href="/${l}/contact"`));
      }
      check(`${who} ${l} /${p}, tables ${tables}: link ${shown ? "shown" : "hidden"}`, r.status === 200 && linked === shown, `${r.status} linked=${linked}`);
    }
  }
  const help = await call(`/${l}/contact`, { token: "token-unconfirmed" });
  check(`unconfirmed ${l}: the Contact page opens with its form`, help.status === 200 && /<textarea/.test(await help.text()), help.status);
  await seed();
  await ctl("faults", { faults: [{ match: "/rest/v1/shelf_items", mode: "missing", times: 1000 }] });
  const r = await call(`/${l}/learning/your-data`, { token: "token-unconfirmed" });
  const html = await r.text();
  check(`${l}: with the tables missing the page itself is not found`, (r.status === 404 || html.includes("NEXT_HTTP_ERROR_FALLBACK;404")) && !hasCard(html), r.status);
  const anon = /href="\/[a-z]{2}\/learning\/your-data"/.test(await (await call(`/${l}/privacy`)).text());
  check(`signed out ${l} /privacy: link ${ON ? "shown" : "hidden"}`, anon === ON, anon);
}

// ── Signed out ──
await seed();
for (const l of LOCALES) {
  const r = await call(`/${l}/learning/your-data`);
  const html = await r.text();
  const toLogin = location(r).includes(`/${l}/login?next=`) || html.includes(`/${l}/login?next=`);
  check(`signed out ${l}: sent to sign in, no data controls`, toLogin && !hasCard(html), `${r.status} ${location(r)}`);
}
{
  const before = await state();
  for (const token of [undefined, "token-not-real"]) {
    const who = token ? "bad session" : "signed out";
    check(`${who}: download is 401`, (await call("/api/learning/export", { token })).status === 401);
    check(`${who}: delete is 401`, (await call("/api/learning/data", { token, method: "DELETE" })).status === 401);
    await refusesWrites(who, token, ON ? [401] : [404]);
  }
  check("signed out: the database is unchanged", (await state()) === before);
}

// ── Suspended member (confirmed, then unconfirmed) ──
for (const confirmed of [true, false]) {
  const who = confirmed ? "suspended" : "suspended and unconfirmed";
  await seed();
  if (!confirmed) await sql(`delete from public.age_confirmations where user_id = '${S}'`);
  for (const l of LOCALES) {
    const html = await (await call(`/${l}/learning/your-data`, { token: "token-suspended" })).text();
    check(`${who} ${l}: sees the suspension screen, not the data controls`, html.includes(messages[l].Common.suspendedTitle) && !hasCard(html));
  }
  await refusesWrites(who, "token-suspended", ON ? [403] : [404]);
  // Unchanged by this correction: migration 0064 gives every signed-in owner these two, suspended or not.
  const exp = await call("/api/learning/export", { token: "token-suspended" });
  const data = await exp.json();
  check(`${who}: the download route still returns only their own data`, exp.status === 200 && data.shelf.length === 1 && data.shelf[0].note === "note-of-c", exp.status);
  const del = await call("/api/learning/data", { token: "token-suspended", method: "DELETE" });
  check(`${who}: the delete route still removes only their own data`, del.status === 200 && (await countFor(S)) === 0 && (await countFor(A)) === 2 && (await countFor(U)) === 2, del.status);
  if (!confirmed) await sql(`insert into public.age_confirmations (user_id) values ('${S}')`);
}

// ── The buttons, in a real browser, as the unconfirmed member ──
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
for (const l of LOCALES) {
  await seed();
  const t = messages[l].Learning;
  const context = await browser.createBrowserContext();
  await context.setCookie({ name: "sb-127-auth-token", value: cookieOf("token-unconfirmed"), domain: "localhost", path: "/" });
  const page = await context.newPage();
  await page.setViewport({ width: 390, height: 844 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    // Arrive the way a member would: from the confirmation screen, by its link.
    await page.goto(`${APP}/${l}/confirm-age`, { waitUntil: "networkidle0", timeout: 180000 });
    const link = await page.evaluate((href) => { const a = document.querySelector(`main a[href="${href}"]`); const text = a?.textContent.trim(); a?.click(); return text; }, `/${l}/learning/your-data`);
    check(`unconfirmed ${l} browser: the confirmation screen links to the data page`, link === t.yourDataH, link);
    await page.waitForSelector("#data-h", { timeout: 60000 });
    await page.waitForNetworkIdle({ idleTime: 500, timeout: 60000 }).catch(() => {});
    const info = await page.evaluate(() => ({ path: location.pathname, dir: document.documentElement.dir, wide: document.documentElement.scrollWidth > innerWidth + 1 }));
    check(`unconfirmed ${l} browser: stays on the page, ${l === "he" ? "right to left" : "left to right"}, no overflow`, info.path === `/${l}/learning/your-data` && info.dir === (l === "he" ? "rtl" : "ltr") && !info.wide, JSON.stringify(info));
    const press = (label) => page.evaluate((label) => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === label); b?.click(); return !!b; }, label);
    const downloaded = page.waitForResponse((r) => r.url().endsWith("/api/learning/export"), { timeout: 60000 });
    const pressed = await press(t.exportBtn);
    check(`unconfirmed ${l} browser: the download button works`, pressed && (await downloaded).status() === 200);
    await press(t.deleteBtn);
    await page.waitForSelector("[role=alertdialog]", { timeout: 30000 });
    await press(t.deleteYes);
    await page.waitForFunction((done) => document.querySelector("[role=status]")?.textContent === done, { timeout: 60000 }, t.deleteDone);
    await page.waitForNetworkIdle({ idleTime: 500, timeout: 60000 }).catch(() => {});
    check(`unconfirmed ${l} browser: delete removes only their own data`, (await countFor(U)) === 0 && (await countFor(A)) === 2);
    check(`unconfirmed ${l} browser: still on the page afterwards, no page errors`, new URL(page.url()).pathname === `/${l}/learning/your-data` && errors.length === 0, `${page.url()} ${errors.join(" | ")}`);
  } catch (e) {
    check(`unconfirmed ${l} browser: ran to completion`, false, e.message.slice(0, 200));
  }
  await context.close();
}
await browser.close();

await ctl("reset");
console.log(`\n[${MODE}] ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
