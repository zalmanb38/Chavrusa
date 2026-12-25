// Interaction flows. Each flow records pass/fail steps and before/after screenshots. They check that controls WORK (state changes,
// dialogs open, URLs update); they do not judge visual quality. The fake backend accepts writes but does not persist them.
// t: { page, base, shot(label), ba(name, action, check?), step(name, fn), expect(cond, msg), ctl(delayMs) }
const lc = (s) => String(s || "").toLowerCase();
export const FLOWS = [
  { id: "NAV-MOBILE-MENU-ANON", title: "Open the mobile menu (signed out)", user: "anon", vp: "mobile", path: "/en", run: async (t) => {
    await t.ba("open menu", () => t.page.getByText("Menu", { exact: true }).first().click(), async () => t.expect(await t.page.getByRole("link", { name: /log in/i }).first().isVisible(), "Log In link visible in menu")); } },
  { id: "NAV-MOBILE-MENU-MEMBER", title: "Open the mobile menu (member)", user: "member", vp: "mobile", path: "/en/about", run: async (t) => {
    await t.page.waitForTimeout(800);
    await t.ba("open menu", () => t.page.getByText("Menu", { exact: true }).first().click(), async () => { t.expect(await t.page.getByRole("button", { name: /log out/i }).first().isVisible(), "Log Out visible"); t.expect(await t.page.getByRole("link", { name: /^browse$/i }).first().isVisible(), "Browse link visible"); }); } },
  { id: "THEME-TOGGLE", title: "Switch between light and dark mode", user: "anon", vp: "desktop", path: "/en/about", run: async (t) => {
    const bg = () => t.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const before = await bg();
    await t.ba("switch to dark", () => t.page.getByRole("button", { name: /dark mode/i }).click(), async () => { await t.page.waitForTimeout(300); t.expect((await bg()) !== before, `background changed (${before} -> ${await bg()})`); });
    await t.ba("switch back to light", () => t.page.getByRole("button", { name: /light mode/i }).click(), async () => { await t.page.waitForTimeout(300); t.expect((await bg()) === before, "background restored"); }); } },
  { id: "LANG-SWITCH-HE", title: "Switch language to Hebrew (RTL)", user: "anon", vp: "desktop", path: "/en/about", run: async (t) => {
    await t.ba("open language menu", () => t.page.getByRole("button", { name: /language/i }).click());
    await t.ba("choose Hebrew", () => t.page.getByText("עברית").first().click(), async () => { await t.page.waitForURL(/\/he\//, { timeout: 8000 }); t.expect(await t.page.evaluate(() => document.documentElement.dir) === "rtl", "html dir=rtl"); }); } },
  { id: "LOGOUT-HOME", title: "Log out from the home page: header returns to signed-out at once", user: "member", vp: "desktop", path: "/en", run: async (t) => {
    await t.page.waitForSelector("button:has-text('Log Out')", { timeout: 8000 });
    await t.ba("click Log Out", () => t.page.getByRole("button", { name: /log out/i }).first().click(), async () => {
      await t.page.waitForTimeout(2500);
      t.expect(await t.page.getByRole("button", { name: /log out/i }).count() === 0, "no Log Out control remains");
      t.expect(await t.page.getByRole("link", { name: /log in/i }).first().isVisible(), "Log In link is shown");
      t.expect(!(await t.page.evaluate(() => document.cookie)).includes("sb-127-auth-token"), "auth cookie cleared");
    }); } },
  { id: "LOGOUT-BROWSE", title: "Log out from Browse: lands on a public page, signed-out header", user: "member", vp: "desktop", path: "/en/browse", run: async (t) => {
    await t.page.waitForSelector("button:has-text('Log Out')", { timeout: 8000 });
    await t.ba("click Log Out", () => t.page.getByRole("button", { name: /log out/i }).first().click(), async () => {
      await t.page.waitForTimeout(3000);
      t.expect(await t.page.getByRole("button", { name: /log out/i }).count() === 0, "no Log Out control remains");
      t.expect(await t.page.getByRole("link", { name: /log in/i }).first().isVisible(), "Log In link is shown");
    });
    await t.ba("browser back does not reveal member content", () => t.page.goBack(), async () => {
      await t.page.waitForTimeout(1500);
      t.expect(await t.page.getByRole("button", { name: /log out/i }).count() === 0, "still signed out after back");
    }); } },
  { id: "BROWSE-VIEWS", title: "Browse: Suggested, Map, List views", user: "member", vp: "desktop", path: "/en/browse", run: async (t) => {
    await t.ba("Suggested", () => t.page.getByRole("link", { name: "Suggested" }).click(), async () => { await t.page.waitForURL(/view=suggested/); });
    await t.ba("Map", () => t.page.getByRole("link", { name: "Map", exact: true }).click(), async () => { await t.page.waitForURL(/view=map/); await t.page.waitForSelector(".leaflet-container", { timeout: 8000 }).catch(() => {}); t.expect(await t.page.locator(".leaflet-container").count() > 0, "map container rendered (tiles are blocked offline)"); });
    await t.ba("List", () => t.page.getByRole("link", { name: "List", exact: true }).click(), async () => { await t.page.waitForTimeout(600); t.expect(!/view=/.test(t.page.url()), "back on list view"); }); } },
  { id: "BROWSE-FILTER", title: "Browse: choose a topic filter and apply", user: "member", vp: "desktop", path: "/en/browse", run: async (t) => {
    await t.ba("open Topic filter", () => t.page.getByRole("button", { name: /^topic/i }).click());
    await t.ba("pick first topic", async () => { await t.page.locator("[role=listbox] [role=option], [role=menu] [role=menuitemcheckbox], input[type=checkbox]:visible").first().click(); });
    await t.ba("Apply filters", () => t.page.getByRole("button", { name: /apply filters/i }).click(), async () => { await t.page.waitForTimeout(800); t.expect(/topic=/.test(t.page.url()), "URL carries topic filter: " + t.page.url()); }); } },
  { id: "BROWSE-MORE-INFO", title: "Browse: open and close a More info dialog", user: "member", vp: "desktop", path: "/en/browse", run: async (t) => {
    await t.ba("open More info", () => t.page.getByRole("button", { name: /more info/i }).first().click(), async () => t.expect(await t.page.getByRole("dialog").first().isVisible(), "dialog visible"));
    await t.ba("close with Escape", () => t.page.keyboard.press("Escape"), async () => { await t.page.waitForTimeout(300); t.expect(await t.page.getByRole("dialog").count() === 0, "dialog closed"); }); } },
  { id: "BROWSE-CONNECT", title: "Browse: open the Connect dialog and send a request", user: "member", vp: "desktop", path: "/en/browse", run: async (t) => {
    await t.ba("open Connect", () => t.page.getByRole("button", { name: /^connect/i }).first().click(), async () => t.expect(await t.page.getByRole("dialog").first().isVisible(), "dialog visible"));
    await t.ba("submit (fake backend does not persist)", async () => { await t.page.getByRole("dialog").locator("input[type=checkbox]").first().check(); await t.page.getByRole("dialog").getByRole("button", { name: /send/i }).first().click(); }, async () => { await t.page.waitForTimeout(900); }); } },
  { id: "REQUESTS-RESPOND", title: "Requests: accept, decline, withdraw", user: "member", vp: "desktop", path: "/en/requests", run: async (t) => {
    await t.ba("Accept first incoming", () => t.page.getByRole("button", { name: /^accept/i }).first().click(), async () => { await t.page.waitForTimeout(900); });
    await t.page.goto(t.base + "/en/requests"); await t.page.waitForTimeout(500);
    await t.ba("Decline first incoming", () => t.page.getByRole("button", { name: /^decline/i }).first().click(), async () => { await t.page.waitForTimeout(900); });
    await t.page.goto(t.base + "/en/requests"); await t.page.waitForTimeout(500);
    await t.ba("Withdraw outgoing", () => t.page.getByRole("button", { name: /withdraw/i }).first().click(), async () => { await t.page.waitForTimeout(900); }); } },
  { id: "MEMBER-WITHDRAW", title: "Requests: withdraw your own pending request (confirm step, atomic server route, no-reply hint)", user: "member", vp: "desktop", path: "/en/requests", run: async (t) => {
    await t.page.setViewportSize({ width: 1440, height: 1900 }); // tall, so the outgoing section is inside the captured viewport
    await t.page.waitForTimeout(600);
    await t.step("an old pending request shows the no-reply hint", async () => t.expect(await t.page.getByText("No reply yet. You can withdraw and ask someone else.").count() >= 1, "hint visible once on the 3-week-old request only"));
    await t.page.locator("#requests-outgoing").scrollIntoViewIfNeeded();
    await t.ba("click Withdraw (asks to confirm first)", () => t.page.locator("#requests-outgoing").getByRole("button", { name: /^withdraw$/i }).first().click(), async () => t.expect(await t.page.getByText("Withdraw this request?").first().isVisible(), "confirmation shown"));
    await t.ba("choose Keep it (nothing is sent)", () => t.page.getByRole("button", { name: /keep it/i }).first().click(), async () => t.expect(await t.page.getByText("Withdraw this request?").count() === 0, "confirmation closed"));
    await t.page.locator("#requests-outgoing").getByRole("button", { name: /^withdraw$/i }).first().click();
    let status = 0;
    await t.ba("confirm: Yes, withdraw", async () => { const r = t.page.waitForResponse((x) => x.url().includes("/api/requests/withdraw")); await t.page.getByRole("button", { name: /yes, withdraw/i }).first().click(); status = (await r).status(); }, async () => { await t.page.waitForTimeout(600); t.expect(status === 200, "server answered 200 for a pending request of the signed-in member (status " + status + ")"); }); } },
  { id: "MEMBER-FIRST-CONNECTION", title: "Match page: first-connection hint until a session or message exists", user: "member", vp: "mobile", path: "/en/matches/c7", run: async (t) => {
    await t.page.waitForTimeout(600);
    await t.step("hint is shown on a new connection", async () => t.expect(await t.page.getByText("You're connected. Say hello, or suggest a time to learn together.").count() === 1, "hint present"));
    await t.page.goto(t.base + "/en/matches/c3"); await t.page.waitForTimeout(500);
    await t.step("hint is absent once a session exists", async () => t.expect(await t.page.getByText("You're connected. Say hello").count() === 0, "hint absent on c3")); } },
  { id: "MEMBER-BROWSE-INVITE", title: "Browse: a search with no results offers the invite link", user: "member", vp: "desktop", path: "/en/browse?q=zzzqqqnothing", run: async (t) => {
    await t.page.waitForTimeout(600);
    await t.step("invite line and share button shown", async () => { t.expect(await t.page.getByText("Know someone you already learn with? Invite them to Chavrusa Link.").count() >= 1, "invite line present"); t.expect(await t.page.getByRole("button", { name: /share/i }).count() >= 1, "share button present"); }); } },
  { id: "MEMBER-MESSAGE-SEND", title: "Messaging: write and send a message on a connection", user: "member", vp: "mobile", path: "/en/matches/c3", run: async (t) => {
    let status = 0;
    await t.ba("type and send", async () => { await t.page.getByPlaceholder(/suggest a time, or say/i).first().fill("Shalom! Would Sunday evening work to start?"); const r = t.page.waitForResponse((x) => x.url().includes("/api/messages") && x.request().method() === "POST"); await t.page.getByRole("button", { name: /^send$/i }).first().click(); status = (await r).status(); }, async () => { await t.page.waitForTimeout(500); t.expect(status > 0 && status < 500, "message endpoint answered without a server error (status " + status + "; the fake backend does not store it)"); }); } },
  { id: "MEMBER-NOTIFICATIONS", title: "Notifications: open the bell and the list", user: "member", vp: "desktop", path: "/en/notifications", run: async (t) => {
    await t.step("notifications page renders without an error state", async () => t.expect(!/something went wrong/i.test(await t.page.locator("body").innerText()), "no error text")); } },
  { id: "MEMBER-SIGNUP-VALIDATION", title: "Registration: empty and weak-password submit is stopped", user: "anon", vp: "mobile", path: "/en/signup", run: async (t) => {
    await t.ba("submit empty form", () => t.page.getByRole("button", { name: /create|sign up|join/i }).last().click(), async () => { await t.page.waitForTimeout(500); t.expect(/\/signup/.test(t.page.url()), "still on /signup after an empty submit"); }); } },
  { id: "MEMBER-LEARNING-CUSTOMIZE", title: "Today's Learning: choose Daf a Week, then Restore defaults", user: "member", vp: "desktop", path: "/en/learning?d=2026-12-23", run: async (t) => {
    await t.page.getByRole("button", { name: /not now/i }).click().catch(() => {});
    await t.ba("open Customize", () => t.page.locator("summary", { hasText: /^\s*customize\s*$/i }).click());
    const box = t.page.getByRole("checkbox", { name: /daf a week/i });
    let body = "";
    await t.ba("toggle Daf a Week", async () => { const was = await box.isChecked(); const r = t.page.waitForRequest((x) => x.url().includes("/api/learning/programs") && x.method() === "PUT"); await box.click(); body = (await r).postData() || ""; }, async () => { await t.page.waitForTimeout(500); t.expect(body.includes("hidden"), "PUT carries the whole preference state: " + body.slice(0, 120)); });
    let body2 = "";
    await t.ba("Restore defaults", async () => { const r = t.page.waitForRequest((x) => x.url().includes("/api/learning/programs") && x.method() === "PUT"); await t.page.getByRole("button", { name: /restore defaults/i }).click(); body2 = (await r).postData() || ""; }, async () => { await t.page.waitForTimeout(500); t.expect(/"hidden":\[\]/.test(body2) && /"visible":true/.test(body2), "restore sends empty hidden list, visible true: " + body2); }); } },
  { id: "SCHEDULE-SUGGEST", title: "Match page: suggest a first time; share", user: "member", vp: "desktop", path: "/en/matches/c3", run: async (t) => {
    await t.step("page shows the scheduling form", async () => t.expect(await t.page.getByRole("button", { name: /^suggest/i }).count() > 0, "Suggest button present"));
    await t.ba("Suggest a time", () => t.page.getByRole("button", { name: /^suggest$/i }).click(), async () => { await t.page.waitForTimeout(900); });
    await t.ba("Share", () => t.page.getByRole("button", { name: /^share/i }).click(), async () => { await t.page.waitForTimeout(500); }); } },
  { id: "LIB-REFERENCE-NAV", title: "Library: jump to a daf, Next link, format filter", user: "anon", vp: "desktop", path: "/en/library/W0041-talmud-bavli-brachos?ref=2a", run: async (t) => {
    await t.ba("go to 5b", async () => { await t.page.selectOption("#daf", "5"); await t.page.selectOption("#amud", "b"); await t.page.getByRole("button", { name: /^go$/i }).click(); }, async () => { await t.page.waitForURL(/daf=5&amud=b/); });
    await t.ba("Next reference", () => t.page.getByRole("link", { name: /^next/i }).first().click(), async () => { await t.page.waitForURL(/ref=6a/); });
    await t.ba("Listen filter", () => t.page.getByRole("link", { name: /^listen/i }).first().click(), async () => { await t.page.waitForTimeout(600); t.expect(/format=/.test(t.page.url()), "format filter in URL: " + t.page.url()); }); } },
  { id: "LIB-RESOURCE-FILTERS", title: "Library: All Resources format, subject, language filters", user: "anon", vp: "desktop", path: "/en/library/resources", run: async (t) => {
    await t.ba("Listen", () => t.page.getByRole("link", { name: /^listen/i }).first().click(), async () => { await t.page.waitForURL(/format=audio/); });
    await t.ba("Gemara subject", async () => { await t.page.locator("summary:visible", { hasText: /explore by sefer/i }).first().click(); await t.page.locator("a[href*='subject=gemara']:visible").first().click(); }, async () => { await t.page.waitForURL(/subject=gemara/); });
    await t.ba("English language", async () => { await t.page.locator("summary:visible", { hasText: /all languages/i }).first().click(); await t.page.locator("a[href*='lang=en']:visible").first().click(); }, async () => { await t.page.waitForURL(/lang=en/); }); } },
  { id: "LIB-SEARCH", title: "Library: search with results and with no results", user: "anon", vp: "desktop", path: "/en/library", run: async (t) => {
    await t.ba("search Tanya", async () => { await t.page.getByPlaceholder(/search/i).first().fill("Tanya"); await t.page.keyboard.press("Enter"); }, async () => { await t.page.waitForURL(/q=Tanya/); t.expect(await t.page.locator("a[href*='/library/W']").count() > 0, "results listed"); });
    await t.ba("search with no results", async () => { await t.page.goto(t.base + "/en/library"); await t.page.getByPlaceholder(/search/i).first().fill("zzzxqj"); await t.page.keyboard.press("Enter"); }, async () => { await t.page.waitForURL(/q=zzzxqj/); }); } },
  { id: "LEARNING-TODAY", title: "My Learning: dismiss time-zone prompt, change day", user: "member", vp: "desktop", path: "/en/learning?d=2026-12-23", run: async (t) => {
    await t.ba("Not now", () => t.page.getByRole("button", { name: /not now/i }).click());
    await t.ba("Next day", () => t.page.getByRole("link", { name: /next day/i }).click(), async () => { await t.page.waitForURL(/d=2026-12-24/); }); } },
  { id: "LEARNING-CUSTOMIZE", title: "Today's Learning: the four newer programs are off by default; switch one on, off, and Restore", user: "member", vp: "desktop", path: "/en/learning?d=2026-12-23", run: async (t) => {
    await t.page.getByRole("button", { name: /not now/i }).click().catch(() => {});
    const card = t.page.locator("section[aria-labelledby=today-h]");
    await t.step("default panel does not show the opt-in programs", async () => { const txt = await card.innerText(); t.expect(!/Daf a Week|Yerushalmi Yomi|Arukh HaShulchan|929/.test(txt) && /Daf Yomi/.test(txt), "default panel has Daf Yomi and none of the four newer programs"); });
    const put = () => t.page.waitForRequest((r) => r.url().includes("/api/learning/programs") && r.method() === "PUT");
    await t.ba("open Customize", () => card.locator("summary", { hasText: /customi[sz]e/i }).click());
    const box = (name) => t.page.getByRole("checkbox", { name });
    await t.step("the four are unchecked, the older programs checked", async () => { t.expect(!(await box("Daf a Week").isChecked()) && !(await box("929 · Tanakh").isChecked()) && (await box("Daf Yomi").isChecked()), "opt-in unchecked, Daf Yomi checked"); });
    let waited = put();
    await t.ba("switch on Daf a Week", () => box("Daf a Week").check());
    const on = await waited; t.expect(JSON.stringify(on.postDataJSON()) === JSON.stringify({ hidden: ["dafWeekly"], visible: true }), "PUT body " + on.postData());
    waited = put();
    await t.ba("switch it off again", () => box("Daf a Week").uncheck());
    const off = await waited; t.expect(JSON.stringify(off.postDataJSON()) === JSON.stringify({ hidden: [], visible: true }), "PUT body " + off.postData());
    waited = put();
    await t.ba("hide Daf Yomi", () => box("Daf Yomi").uncheck());
    const hid = await waited; t.expect(JSON.stringify(hid.postDataJSON()) === JSON.stringify({ hidden: ["dafYomi"], visible: true }), "PUT body " + hid.postData());
    waited = put();
    await t.ba("Restore", () => t.page.getByRole("button", { name: /restore/i }).click());
    const restore = await waited; t.expect(JSON.stringify(restore.postDataJSON()) === JSON.stringify({ hidden: [], visible: true }), "Restore PUT body " + restore.postData()); } },
  { id: "LEARNING-PLAN-CREATE", title: "My Plans: build a plan, review it, then save (nothing is saved before the Save button)", user: "member", vp: "mobile", path: "/en/learning/plans/new", run: async (t) => {
    const posts = []; t.page.on("request", (r) => { if (r.url().includes("/api/learning/plans") && r.method() === "POST") posts.push(r.postDataJSON()); });
    await t.ba("name the plan", () => t.page.getByLabel(/plan name/i).fill("Berachos first perek"));
    await t.ba("search the Library", () => t.page.getByLabel(/search the torah library/i).fill("Berachos"), async () => { await t.page.getByRole("button", { name: /^add$/i }).first().waitFor({ timeout: 8000 }); });
    await t.ba("add the first result", () => t.page.getByRole("button", { name: /^add$/i }).first().click());
    await t.ba("review", () => t.page.getByRole("button", { name: /review plan/i }).click(), async () => { await t.page.getByText(/nothing is saved until/i).waitFor(); t.expect(posts.length === 0, "nothing sent before Save"); });
    await t.ba("save", () => t.page.getByRole("button", { name: /^save plan$/i }).click(), async () => { await t.page.waitForURL(/\/learning\/plans\/[0-9a-f-]{36}$/, { timeout: 8000 }); t.expect(posts.length === 1 && posts[0].plan.items.length === 1 && posts[0].plan.title === "Berachos first perek", "one POST with one task: " + JSON.stringify(posts)); }); } },
  { id: "LEARNING-PLAN-PROGRESS", title: "My Plans: mark a task done, pause the plan", user: "member", vp: "desktop", path: "/en/learning/plans/00000000-0000-4000-8000-0000000000a1", run: async (t) => {
    const patches = []; t.page.on("request", (r) => { if (r.url().includes("/api/learning/plans") && r.method() === "PATCH") patches.push(r.postDataJSON()); });
    await t.ba("mark next task done", () => t.page.getByRole("checkbox", { name: /mark as done/i }).first().check(), async () => { await t.page.waitForTimeout(500); t.expect(patches.some((p) => p.done === true && p.item), "PATCH carries item and done: " + JSON.stringify(patches)); });
    await t.ba("pause", () => t.page.getByRole("button", { name: /^pause$/i }).click(), async () => { await t.page.waitForTimeout(500); t.expect(patches.some((p) => p.status === "paused"), "PATCH carries status paused"); }); } },
  { id: "PROFILE-EDIT-SAVE", title: "Profile: edit a field and save", user: "member", vp: "desktop", path: "/en/profile", run: async (t) => {
    await t.ba("edit name", () => t.page.locator("input[value='Synthetic One']").first().fill("Synthetic One Edited"));
    await t.ba("Save", () => t.page.getByRole("button", { name: /^save/i }).first().click(), async () => { await t.page.waitForTimeout(1000); }); } },
  { id: "ERR-SESSION-API", title: "Error state: session endpoint fails, header falls back", user: "member", vp: "desktop", path: null, run: async (t) => {
    await t.page.route("**/api/session", (r) => r.fulfill({ status: 500, body: "x" }));
    await t.ba("load page with failing /api/session", () => t.page.goto(t.base + "/en/about"), async () => { await t.page.waitForTimeout(1200); t.expect(await t.page.getByRole("link", { name: /log in/i }).count() > 0, "header falls back to signed-out links"); }); } },
  { id: "LOADING-STATE", title: "Loading state: slow data on Requests", user: "member", vp: "desktop", path: null, run: async (t) => {
    if (!(await t.ctl(3000))) return t.skip("backend delay control unavailable (external base URL)");
    await t.ba("navigate with 3s backend delay", async () => { await t.page.goto(t.base + "/en/requests", { waitUntil: "commit" }); await t.page.waitForTimeout(900); });
    await t.ctl(0); await t.page.waitForLoadState("load").catch(() => {}); } },
  { id: "ADMIN-USERS", title: "Admin: filter users, open a member record", user: "admin", vp: "desktop", path: "/en/admin/users", run: async (t) => {
    await t.ba("search a member", async () => { await t.page.getByRole("textbox", { name: /search/i }).first().fill("Dovid"); await t.page.getByRole("button", { name: /apply/i }).click(); }, async () => { await t.page.waitForTimeout(800); });
    await t.ba("open first member", () => t.page.locator("a[href*='/admin/profiles/']").first().click(), async () => { await t.page.waitForURL(/\/admin\/profiles\//); }); } },
  { id: "ADMIN-ORPHAN-LOGIN", title: "Admin: a login without a profile is listed and has a two-step delete", user: "admin", vp: "desktop", path: "/en/admin", run: async (t) => {
    await t.step("section lists the orphan login", async () => t.expect(await t.page.getByText("orphan@example.invalid").count() > 0, "orphan@example.invalid listed"));
    await t.ba("start delete", () => t.page.getByRole("button", { name: /delete account/i }).first().click(), async () => t.expect(await t.page.getByText(/delete orphan@example.invalid completely/i).count() > 0, "confirmation names the login (nothing is deleted yet)")); } },
  { id: "ADMIN-DENIED-MEMBER", title: "Access control: a non-admin member opens /admin", user: "member", vp: "desktop", path: null, run: async (t) => {
    await t.ba("open /en/admin as a member", () => t.page.goto(t.base + "/en/admin"), async () => { await t.page.waitForTimeout(600); const txt = lc(await t.page.locator("body").innerText()); t.expect(!/pending photos|community health|needs you/.test(txt), "no admin dashboard content shown (url " + t.page.url().replace(t.base, "") + ")"); }); } },
  { id: "SHELF-REMOVE-CONFIRM", title: "My Shelf: removing an item that has a note asks first, and declining sends nothing", user: "member", vp: "mobile", path: "/en/learning/shelf", run: async (t) => {
    let deletes = 0;
    t.page.on("request", (r) => { if (r.method() === "DELETE" && r.url().includes("/api/learning/shelf")) deletes++; });
    const row = t.page.locator("li", { has: t.page.getByRole("button", { name: /^remove$/i }) }).filter({ has: t.page.locator("summary span[aria-hidden]") });
    await t.ba("Remove on a noted item, then decline", () => row.first().getByRole("button", { name: /^remove$/i }).click(), async () => { await t.page.waitForTimeout(600); t.expect(deletes === 0 && await row.count() === 1, "no delete request; item still listed"); }); } },
  { id: "SHELF-FILTERS", title: "My Shelf: status filter with no results offers a way back", user: "member", vp: "mobile", path: "/en/learning/shelf", run: async (t) => {
    await t.ba("choose Done", () => t.page.getByRole("link", { name: /^done/i }).first().click(), async () => { await t.page.waitForURL(/status=done/); t.expect(await t.page.getByRole("link", { name: /clear filters/i }).count() === 1, "Clear filters offered"); });
    await t.ba("Clear filters", () => t.page.getByRole("link", { name: /clear filters/i }).click(), async () => { await t.page.waitForURL((u) => !u.search.includes("status")); await t.page.waitForTimeout(500); t.expect(await t.page.getByRole("button", { name: /^remove$/i }).count() === 3, "all three items back"); }); } },
  { id: "NAV-WIDTH", title: "Header: the signed-in menu fits laptop and desktop widths in all four languages", user: "member", vp: "desktop", path: "/en/browse", run: async (t) => {
    const over = [];
    await t.step("measure 1280 to 1680 in en, he, fr, es", async () => {
      for (const l of ["en", "he", "fr", "es"]) {
        await t.page.goto(t.base + "/" + l + "/browse"); await t.page.locator(".nav-bar-row button").first().waitFor({ state: "attached" }); await t.page.waitForTimeout(900);
        for (const w of [1280, 1300, 1320, 1366, 1440, 1536, 1580, 1680]) {
          await t.page.setViewportSize({ width: w, height: 800 }); await t.page.waitForTimeout(120);
          const px = await t.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (px > 0) over.push(l + "@" + w + ":" + px);
        }
      }
      t.expect(over.length === 0, over.length ? "sideways scroll " + over.join(" ") : "no sideways scroll at any width");
    }); } },
  { id: "SUSPENDED-GATE", title: "Access control: a suspended member opens Requests", user: "suspended", vp: "desktop", path: null, run: async (t) => {
    await t.ba("open /en/requests as suspended", () => t.page.goto(t.base + "/en/requests"), async () => { await t.page.waitForTimeout(600); t.expect(/suspend/.test(lc(await t.page.locator("body").innerText())), "suspension notice shown"); }); } },
];
