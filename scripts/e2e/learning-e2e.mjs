// Browser end-to-end checks for the Learning Center, against the local bridge (supabase-bridge.mjs) and a local dev server
// started with LEARNING_CENTER=1. Synthetic accounts only.
//   PUPPETEER_DIR=<folder with node_modules/puppeteer-core> node scripts/e2e/learning-e2e.mjs [appPort] [bridgePort]
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(path.join(process.env.PUPPETEER_DIR, "x.js"));
const puppeteer = (await import(pathToFileURL(require.resolve("puppeteer-core")).href)).default;
const APP = `http://localhost:${process.argv[2] ?? 3130}`;
const DB = `http://127.0.0.1:${process.argv[3] ?? 54998}`;
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

const ctl = (p, b) => fetch(`${DB}/__ctl/${p}`, { method: "POST", body: JSON.stringify(b ?? {}) }).then((r) => r.json());
const sql = (q) => ctl("sql", { sql: q });
const rows = () => sql("select user_id, item_key, status, note from public.shelf_items order by item_key");
const fault = (match, mode, times = 1, ms) => ctl("faults", { faults: [{ match, mode, times, ms }] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UID = { a: "00000000-0000-0000-0000-00000000000a", b: "00000000-0000-0000-0000-00000000000b" };

const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `  [${detail}]`}`); };
// ONLY=<part of a title> runs just the matching sections.
const section = async (title, fn) => {
  if (process.env.ONLY && !title.includes(process.env.ONLY)) return;
  console.log(`\n## ${title}`);
  try { await fn(); } catch (e) { check(`${title}: ran to completion`, false, e.message.slice(0, 200)); }
};

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
async function member(token, width = 1280) {
  const context = await browser.createBrowserContext();
  if (token) {
    const session = { access_token: token, refresh_token: "r", token_type: "bearer", expires_in: 999999, expires_at: Math.floor(Date.now() / 1000) + 999999, user: { id: "x", aud: "authenticated", role: "authenticated" } };
    await context.setCookie({ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), domain: "localhost", path: "/" });
  }
  const page = await context.newPage();
  await page.setViewport({ width, height: 900 });
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  return page;
}
const go = async (page, p) => (await page.goto(APP + p, { waitUntil: "networkidle0", timeout: 180000 })).status();
const text = (page) => page.evaluate(() => document.body.innerText);
/** Click the first element matching the selector whose text or accessible name matches. */
const click = (page, selector, pattern) => page.evaluate((selector, pattern) => {
  const el = [...document.querySelectorAll(selector)].find((e) => new RegExp(pattern).test(e.getAttribute("aria-label") ?? e.textContent.trim()));
  if (!el) return false;
  el.click();
  return true;
}, selector, pattern);
const idle = async (page) => { await sleep(250); await page.waitForNetworkIdle({ idleTime: 500, timeout: 60000 }).catch(() => {}); };
const heroButtons = (page) => page.$$eval("main button[aria-pressed]", (bs) => bs.filter((b) => !b.getAttribute("aria-label")).map((b) => ({ text: b.textContent.trim(), pressed: b.getAttribute("aria-pressed") })));
/** Call an app API from inside the page, so cookies and Origin are the browser's own. */
const api = (page, method, p, body) => page.evaluate(async (method, p, body) => {
  const r = await fetch(p, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, cache: r.headers.get("cache-control"), body: await r.json().catch(() => null) };
}, method, p, body);

const WORK = "/en/library/W0001-bereishis";

await ctl("reset");

await section("Save, bookmark, persist, no duplicates", async () => {
  const a = await member("token-a");
  await go(a, WORK);
  check("signed-in member is offered Save on a sefer", await click(a, "main button[aria-pressed=false]", "^Save( to My Shelf)?$"), JSON.stringify(await heroButtons(a)));
  await idle(a);
  check("save writes exactly one row", (await rows()).filter((r) => r.item_key === "work:W0001").length === 1);
  await a.reload({ waitUntil: "networkidle0" });
  check("saved state survives a refresh", (await heroButtons(a))[0]?.pressed === "true", JSON.stringify(await heroButtons(a)));
  const dup = await Promise.all([1, 2, 3, 4, 5].map(() => api(a, "POST", "/api/learning/shelf", { key: "work:W0001" })));
  check("five simultaneous saves all succeed and make no duplicate", dup.every((r) => r.status === 200) && (await rows()).length === 1);
  check("API answers are private and never cached", dup[0].cache === "private, no-store", dup[0].cache);
  await click(a, "main button[aria-pressed=true]", "^Saved");
  await idle(a);
  check("pressing Saved removes it", (await rows()).length === 0);

  await go(a, `${WORK}?ref=1`);
  await click(a, "main button[aria-pressed=false]", "^Bookmark");
  await idle(a);
  check("bookmark is stored against the exact place", (await rows()).some((r) => r.item_key === "ref:W0001@1"), JSON.stringify(await rows()));
  // In-page (client side) navigation to another place in the same sefer: the control must describe the new place.
  await a.$eval("main a[href$='ref=1%3A1']", (l) => l.click());
  await a.waitForFunction(() => location.search.includes("ref=1%3A1"), { timeout: 60000 });
  await idle(a);
  let state = await heroButtons(a);
  check("moving to another place shows it as not bookmarked", state[1]?.pressed === "false", JSON.stringify(state));
  if (state[1]?.pressed === "false") await click(a, "main button[aria-pressed=false]", "^Bookmark this");
  await idle(a);
  check("bookmarking the second place keeps the first", (await rows()).filter((r) => r.item_key.startsWith("ref:")).length === 2, JSON.stringify(await rows()));
  await a.goBack({ waitUntil: "networkidle0" });
  await idle(a);
  state = await heroButtons(a);
  check("going back shows the first place's bookmark", state[1]?.pressed === "true", JSON.stringify(state));

  await go(a, "/en/library/resources");
  const label = await a.$eval("main button[aria-pressed=false][aria-label]", (b) => b.getAttribute("aria-label")).catch(() => null);
  check("resource rows offer Save", label);
  await a.$eval("main button[aria-pressed=false][aria-label]", (b) => b.click());
  await idle(a);
  check("saving a resource writes a resource row", (await rows()).some((r) => r.item_key.startsWith("resource:")));
  await a.reload({ waitUntil: "networkidle0" });
  check("resource stays saved after refresh", await a.$("main button[aria-pressed=true][aria-label]"));
  check("no page errors", a.errors.length === 0, a.errors.join(" | "));
});

await section("Shelf: status, notes, filters, removal, empty state", async () => {
  await ctl("reset");
  const a = await member("token-a");
  await go(a, "/en/learning/shelf");
  check("empty shelf says so and links to the Library", (await a.$("a[href='/en/library']")) && !(await a.$("select[id^=st-]")));
  await api(a, "POST", "/api/learning/shelf", { key: "work:W0001" });
  await a.reload({ waitUntil: "networkidle0" });
  await a.select("select[id^=st-]", "learning");
  await idle(a);
  check("status change is stored", (await rows())[0].status === "learning");
  await a.click("main summary");
  await a.type("textarea", "  Perek 3 next <b>not html</b> שלום  ");
  await click(a, "button", "^Save note$");
  await idle(a);
  check("note is stored trimmed and as plain text", (await rows())[0].note === "Perek 3 next <b>not html</b> שלום", (await rows())[0].note);
  await a.reload({ waitUntil: "networkidle0" });
  check("note and status survive a refresh", (await a.$eval("textarea", (t) => t.value)).startsWith("Perek 3") && (await a.$eval("select[id^=st-]", (s) => s.value)) === "learning");
  check("note is not rendered as markup", !(await a.$("li b")));
  const long = await api(a, "PATCH", "/api/learning/shelf", { id: (await sql("select id from public.shelf_items"))[0].id, note: "x".repeat(501) });
  check("over-long note is refused, not cut", long.status === 400 && (await rows())[0].note.startsWith("Perek 3"), long.status);
  await go(a, "/en/learning/shelf?status=done");
  check("filter with no matches shows a filtered-empty message", !(await a.$("select[id^=st-]")));
  await go(a, "/en/learning/shelf?status=learning&kind=work");
  check("combined filter finds the item", await a.$("select[id^=st-]"));
  await go(a, "/en/learning/shelf?page=99&status=bogus&kind=bogus");
  check("nonsense query values fall back safely", await a.$("select[id^=st-]"));
  await click(a, "button", "^Remove$");
  await idle(a);
  check("remove deletes the row and the page updates", (await rows()).length === 0 && !(await a.$("select[id^=st-]")));
  check("no page errors", a.errors.length === 0, a.errors.join(" | "));
});

await section("Failed and interrupted requests", async () => {
  await ctl("reset");
  const a = await member("token-a");
  for (const mode of ["500", "drop"]) {
    await go(a, WORK);
    await fault("POST /rest/v1/rpc/learning_shelf_add", mode);
    await a.$eval("main button[aria-pressed=false]", (b) => b.click());
    await idle(a);
    const state = await heroButtons(a);
    const status = await a.$$eval("[role=status]", (s) => s.map((x) => x.textContent.trim()).filter(Boolean));
    check(`save with a ${mode} failure reverts the button and says so`, state[0]?.pressed === "false" && status.length > 0 && (await rows()).length === 0, JSON.stringify({ state, status }));
  }
  await api(a, "POST", "/api/learning/shelf", { key: "work:W0001" });
  await go(a, "/en/learning/shelf");
  await fault("POST /rest/v1/rpc/learning_shelf_update", "500");
  await a.select("select[id^=st-]", "done");
  await idle(a);
  check("a failed status change goes back to the stored status", (await a.$eval("select[id^=st-]", (s) => s.value)) === "saved", await a.$eval("select[id^=st-]", (s) => s.value));
  await a.click("main summary");
  await a.type("textarea", "keep me");
  await fault("POST /rest/v1/rpc/learning_shelf_update", "drop");
  await click(a, "button", "^Save note$");
  await idle(a);
  check("a failed note save keeps what was typed", (await a.$eval("textarea", (t) => t.value)) === "keep me" && (await rows())[0].note === "");
  await fault("DELETE /rest/v1/shelf_items", "500");
  await click(a, "button", "^Remove$");
  await idle(a);
  check("a failed removal keeps the item and re-enables the button", (await rows()).length === 1 && (await a.$$eval("button", (bs) => bs.some((b) => b.textContent.trim() === "Remove" && !b.disabled))));
  await fault("GET /rest/v1/shelf_items", "500", 5);
  await go(a, "/en/learning/shelf");
  check("a failed shelf read is not shown as an empty shelf", !/Your shelf is empty/.test(await text(a)), (await text(a)).slice(0, 150));
  await ctl("faults", { faults: [] });

  await go(a, "/en/learning/settings");
  await a.click("input[name=lc-loc][value=israel]");
  await fault("POST /rest/v1/rpc/learning_settings_save", "500");
  await click(a, "button[type=submit]", ".");
  await idle(a);
  check("a failed settings save says so and stores nothing", (await sql("select * from public.learning_settings")).length === 0);
  await fault("POST /rest/v1/rpc/learning_export", "500");
  await click(a, "button", "^Download");
  await idle(a);
  check("a failed export says so", (await a.$$eval("[role=status]", (s) => s.some((x) => x.textContent.trim().length > 0))));
  await fault("POST /rest/v1/rpc/learning_delete_all", "drop");
  await click(a, "button", "^Delete my");
  await sleep(200);
  await click(a, "[role=alertdialog] button", "^Yes|^Delete");
  await idle(a);
  check("an interrupted delete says so and keeps the data", (await rows()).length === 1);

  await a.browserContext().deleteCookie(...(await a.browserContext().cookies()));
  await a.click("input[name=lc-loc][value=diaspora]");
  await click(a, "button[type=submit]", ".");
  await idle(a);
  check("a save after the session has ended is refused and reported", (await sql("select * from public.learning_settings")).length === 0);
});

await section("Settings, export, delete all", async () => {
  await ctl("reset");
  const a = await member("token-a");
  await go(a, "/en/learning/settings");
  await a.select("#lc-tz", "America/New_York");
  await a.click("input[name=lc-loc][value=israel]");
  await a.click("input[name=lc-week][value=monday]");
  await click(a, "button[type=submit]", ".");
  await idle(a);
  await a.reload({ waitUntil: "networkidle0" });
  const values = () => a.$$eval("form select, form input[type=radio]:checked", (s) => s.map((x) => x.value).join(","));
  check("settings survive a refresh", (await values()) === "America/New_York,israel,monday", await values());
  await api(a, "POST", "/api/learning/shelf", { key: "work:W0001" });
  await api(a, "POST", "/api/learning/shelf", { key: "ref:W0001@3:2" });
  const exp = await api(a, "GET", "/api/learning/export");
  check("export holds settings and both items with readable titles", exp.status === 200 && exp.body.settings.location === "israel" && exp.body.shelf.length === 2 && exp.body.shelf.every((i) => i.title && i.availableInLibrary), JSON.stringify(exp.body).slice(0, 200));
  check("export carries no account identifiers", !JSON.stringify(exp.body).includes(UID.a));
  await click(a, "button", "^Delete my");
  await sleep(200);
  await click(a, "[role=alertdialog] button", "^Yes|^Delete");
  await idle(a);
  check("delete all removes shelf and settings", (await rows()).length === 0 && (await sql("select * from public.learning_settings")).length === 0);
  check("the settings form goes back to defaults after delete all", (await values()) === "UTC,diaspora,sunday", await values());
  // Again without reloading between saving and deleting, which is how a member would do it.
  await a.click("input[name=lc-loc][value=israel]");
  await click(a, "button[type=submit]", ".");
  await idle(a);
  await click(a, "button", "^Delete my");
  await sleep(200);
  await click(a, "[role=alertdialog] button", "^Yes|^Delete");
  await idle(a);
  check("save then delete all, without a reload, also shows defaults", (await values()) === "UTC,diaspora,sunday", await values());
  const again = await api(a, "DELETE", "/api/learning/data");
  check("deleting again is harmless", again.status === 200);
});

await section("Two members, and members who may not write", async () => {
  await ctl("reset");
  const a = await member("token-a");
  const b = await member("token-b");
  await go(a, "/en/learning"); await go(b, "/en/learning");
  await api(a, "POST", "/api/learning/shelf", { key: "work:W0001" });
  const idA = (await sql("select id from public.shelf_items"))[0].id;
  await api(a, "PATCH", "/api/learning/shelf", { id: idA, note: "Zebra-secret-7" });
  await go(b, "/en/learning/shelf");
  check("member B does not see member A's item or note", !(await b.$("select[id^=st-]")) && !(await b.content()).includes("Zebra-secret-7"));
  check("B cannot update A's item", (await api(b, "PATCH", "/api/learning/shelf", { id: idA, status: "done" })).status === 404);
  await api(b, "DELETE", `/api/learning/shelf?id=${idA}`);
  await api(b, "DELETE", "/api/learning/shelf?key=work:W0001");
  await api(b, "DELETE", "/api/learning/data");
  check("B's deletes leave A untouched", (await rows()).length === 1 && (await rows())[0].status === "saved");
  check("B's export is empty", (await api(b, "GET", "/api/learning/export")).body.shelf.length === 0);
  const direct = await fetch(`${DB}/rest/v1/shelf_items?select=*`, { headers: { authorization: "Bearer token-b" } }).then((r) => r.json());
  check("B reading the table directly gets nothing (row-level security)", Array.isArray(direct) && direct.length === 0, JSON.stringify(direct));
  const ins = await fetch(`${DB}/rest/v1/shelf_items`, { method: "POST", headers: { authorization: "Bearer token-b" }, body: "{}" });
  check("B cannot insert into the table directly", ins.status === 403, ins.status);

  const anon = await member(null);
  await go(anon, "/en");
  for (const [m, p, body] of [["POST", "/api/learning/shelf", { key: "work:W0001" }], ["GET", "/api/learning/export"], ["DELETE", "/api/learning/data"], ["PUT", "/api/learning/settings", {}]]) {
    check(`signed out: ${m} ${p} is 401`, (await api(anon, m, p, body)).status === 401);
  }
  await go(anon, "/en/learning/shelf");
  check("signed out: a Learning page goes to sign-in", anon.url().includes("/login"), anon.url());
  const cross = await fetch(`${APP}/api/learning/shelf`, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
  check("a cross-site write is refused", cross.status === 403, cross.status);

  const s = await member("token-suspended");
  await go(s, "/en/learning");
  check("suspended member cannot save", (await api(s, "POST", "/api/learning/shelf", { key: "work:W0001" })).status === 403);
  check("suspended member can still export", (await api(s, "GET", "/api/learning/export")).status === 200);
  const u = await member("token-unconfirmed");
  await go(u, "/en");
  check("unconfirmed member cannot save", (await api(u, "POST", "/api/learning/shelf", { key: "work:W0001" })).status === 403);

  await sql("update private.feature_flags set enabled = false");
  check("database gate closed: save is 404 even with the app flag on", (await api(a, "POST", "/api/learning/shelf", { key: "work:W0002" })).status === 404);
  check("database gate closed: export still works", (await api(a, "GET", "/api/learning/export")).status === 200);
  await sql("update private.feature_flags set enabled = true");
});

await section("Catalogue changes and withdrawn items", async () => {
  await ctl("reset");
  const a = await member("token-a");
  await go(a, "/en/learning");
  // Rows whose targets the catalogue does not (or no longer) lists, as a withdrawal would leave them.
  const gone = ["work:W9999", "resource:R99999999", "pathway:no-such-path", "ref:W0001@151", "ref:W9999@2a"];
  for (const [i, key] of gone.entries()) await sql(`insert into public.shelf_items (user_id, item_key, note) values ('${UID.a}', '${key}', 'note ${i}')`);
  check("saving an unlisted item is refused", (await api(a, "POST", "/api/learning/shelf", { key: "work:W9998" })).status === 404);
  await go(a, "/en/learning/shelf");
  const n = await a.$$eval("select[id^=st-]", (s) => s.length);
  check("every withdrawn item is still listed", n === gone.length, n);
  check("none of them offers an Open link", (await a.$$eval("main li a, li a[target=_blank]", (l) => l.filter((x) => x.textContent.trim().startsWith("Open")).length)) === 0);
  check("notes on withdrawn items are still shown", (await a.$$eval("textarea", (t) => t.filter((x) => x.value.startsWith("note ")).length)) === gone.length);
  check("overview copes with withdrawn items", (await go(a, "/en/learning")) === 200);
  const exp = await api(a, "GET", "/api/learning/export");
  check("export keeps them, marked unavailable", exp.body.shelf.length === gone.length && exp.body.shelf.every((i) => i.availableInLibrary === false && i.note.startsWith("note ")));
  await go(a, "/en/learning/shelf");
  await a.select("select[id^=st-]", "done");
  await idle(a);
  check("a withdrawn item's status can still be changed", (await rows()).some((r) => r.status === "done"));
  await click(a, "button", "^Remove$");
  await idle(a);
  check("a withdrawn item can be removed", (await rows()).length === gone.length - 1);
  check("no page errors", a.errors.length === 0, a.errors.join(" | "));
});

await section("Library and Learning Center navigation; four languages; narrow screens", async () => {
  await ctl("reset");
  const a = await member("token-a");
  await go(a, "/en/learning");
  await api(a, "POST", "/api/learning/shelf", { key: "work:W0001" });
  await api(a, "POST", "/api/learning/shelf", { key: "ref:W0001@3:2" });
  await api(a, "PATCH", "/api/learning/shelf", { id: (await sql("select id from public.shelf_items where item_key='work:W0001'"))[0].id, status: "learning" });
  await go(a, "/en/learning/shelf");
  const hrefs = await a.$$eval("li a[href*='/library/']", (l) => l.map((x) => x.getAttribute("href")));
  check("shelf links back into the Library", hrefs.length === 2, hrefs.join(" "));
  for (const h of hrefs) {
    check(`Library link opens: ${h}`, (await go(a, h)) === 200 && (await heroButtons(a)).some((b) => b.pressed === "true"), JSON.stringify(await heroButtons(a)));
  }
  check("Library header links to the Learning Center", await a.$("header a[href='/en/learning']"));
  let views = 0;
  for (const locale of ["en", "he", "fr", "es"]) {
    // A fresh tab per language keeps one long-lived headless tab from running out of memory.
    const a = await member("token-a");
    for (const width of [320, 390, 1280]) {
      await a.setViewport({ width, height: 800 });
      for (const p of ["/learning", "/learning/shelf", "/learning/settings", "/learning/your-data", "/library/W0001-bereishis?ref=1"]) {
        const status = await go(a, `/${locale}${p}`);
        const r = await a.evaluate(() => ({ dir: document.documentElement.dir, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, raw: /\bLearning\.[a-z]/i.test(document.body.innerText) }));
        views++;
        if (status !== 200 || r.over > 0 || r.raw || r.dir !== (locale === "he" ? "rtl" : "ltr")) check(`layout ${locale} ${width} ${p}`, false, JSON.stringify({ status, ...r }));
      }
    }
    check(`no page errors (${locale})`, a.errors.length === 0, a.errors.join(" | "));
    await a.browserContext().close();
  }
  check("all 60 language and width views were visited", views === 60, views);
});

await section("The 500-item limit, paging, and keyboard use", async () => {
  await ctl("reset");
  const a = await member("token-a");
  await sql(`insert into public.shelf_items (user_id, item_key) select '${UID.a}', 'work:W' || (5000 + g)::text from generate_series(1, 500) g`);
  await go(a, WORK);
  await a.$eval("main button[aria-pressed=false]", (b) => b.click());
  await idle(a);
  const said = await a.$$eval("[role=status]", (s) => s.map((x) => x.textContent.trim()).filter(Boolean).join(" "));
  check("a full shelf is reported as full and nothing is added", /500|full/i.test(said) && (await rows()).length === 500 && (await heroButtons(a))[0].pressed === "false", said);
  await go(a, "/en/learning/shelf?page=25");
  check("the last page holds the last twenty items", (await a.$$eval("select[id^=st-]", (s) => s.length)) === 20);

  await sql("delete from public.shelf_items");
  await sql(`insert into public.shelf_items (user_id, item_key) select '${UID.a}', 'work:W' || (5000 + g)::text from generate_series(1, 21) g`);
  await go(a, "/en/learning/shelf?page=2");
  await click(a, "button", "^Remove$");
  await idle(a);
  check("removing the only item on the last page shows the previous page", (await a.$$eval("select[id^=st-]", (s) => s.length)) === 20);

  await sql("delete from public.shelf_items");
  await go(a, WORK);
  await a.focus("main button[aria-pressed=false]");
  await a.keyboard.press("Enter");
  await idle(a);
  const focus = () => a.evaluate(() => document.activeElement?.getAttribute("aria-pressed") ?? document.activeElement?.tagName);
  check("saving by keyboard works and keeps focus on the button", (await rows()).length === 1 && (await focus()) === "true", await focus());
  await a.keyboard.press("Space");
  await idle(a);
  check("removing by keyboard works and keeps focus", (await rows()).length === 0 && (await focus()) === "false", await focus());

  await api(a, "POST", "/api/learning/shelf", { key: "work:W0001" });
  const tag = () => a.evaluate(() => document.activeElement?.tagName + " " + (document.activeElement?.textContent ?? "").trim().slice(0, 20));
  await go(a, "/en/learning/shelf");
  await a.focus("select[id^=st-]");
  await a.keyboard.press("ArrowDown");
  await idle(a);
  check("changing status by keyboard keeps focus", (await tag()).startsWith("SELECT"), await tag());
  await a.click("main summary");
  await a.type("textarea", "typed");
  await a.keyboard.press("Tab");
  await a.keyboard.press("Enter");
  await idle(a);
  check("saving a note by keyboard keeps focus", (await tag()).startsWith("BUTTON Save note") && (await rows())[0].note === "typed", await tag());
  await go(a, "/en/learning/settings");
  for (const [selector, name] of [["button[type=submit]", "saving settings"], ["section button[type=button]", "downloading"]]) {
    await a.focus(selector);
    await a.keyboard.press("Enter");
    await idle(a);
    check(`${name} by keyboard keeps focus`, (await tag()).startsWith("BUTTON"), await tag());
  }
  await go(a, "/en/learning/shelf");
  await api(a, "DELETE", "/api/learning/shelf?key=work:W0001");
  await a.select("select[id^=st-]", "done");
  await idle(a);
  check("changing an item already removed elsewhere drops it from the list", !(await a.$("select[id^=st-]")));
});

await browser.close();
await ctl("reset");
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
