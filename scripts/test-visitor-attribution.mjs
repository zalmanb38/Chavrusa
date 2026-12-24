// Run with node --test scripts/test-visitor-attribution.mjs. The database half is test-visitor-attribution-db.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
function load(path, requires = {}, globals = {}) {
  const js = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  runInNewContext(js, { module: mod, exports: mod.exports, URL, URLSearchParams, Date, Set, JSON, console, ...globals,
    require: (n) => { assert.ok(n in requires, `unexpected import ${n}`); return requires[n]; } });
  return mod.exports;
}
const plain = (v) => JSON.parse(JSON.stringify(v));
const tags = load("src/lib/attribution/tags.ts");

test("every printed advertising link keeps its own label", () => {
  const sources = ["collive", "5tjt", "flyer", "bulletin", "magazine", "outreach", "whatsapp"];
  const ads = ["mag-full", "mag-half-h", "mag-half-v", "mag-quarter", "news-full", "news-half-h", "news-half-v", "flyer-letter", "flyer-a4",
    "bulletin", "social-landscape", "social-portrait", "social-square", "story", "leaderboard", "mpu", "mobile-large", "mobile", "halfpage-display",
    "newsletter", "feature-tile", "a-full", "c-full"];
  for (const s of sources) for (const c of ads)
    assert.deepEqual(plain(tags.tagFromSearch(`?utm_source=${s}&utm_medium=print&utm_campaign=launch&utm_content=${c}`)), { source: s, medium: "print", content: c });
});

test("free text never becomes a label", () => {
  assert.deepEqual(plain(tags.tagFromSearch("?utm_source=moshe@example.com&utm_medium=<b>&utm_content=' or 1=1")), { source: "other", medium: "other", content: "other" });
  assert.equal(tags.knownSource("direct"), "other"); // a link cannot pose as "no link"
  assert.equal(tags.knownSource({}), "other");
  assert.equal(tags.tagFromSearch("?next=/browse"), null);
  assert.equal(tags.tagFromSearch(""), null);
});

function server(start) { return load("src/lib/attribution/server.ts", {}, { process: { env: start === undefined ? {} : { ATTRIBUTION_START: start } } }); }
test("off unless a valid start date has passed", () => {
  for (const v of [undefined, "", "true", "soon", new Date(Date.now() + 60_000).toISOString()]) assert.equal(server(v).attributionStart(), null, String(v));
  assert.ok(server("2026-01-01T00:00:00Z").attributionStart());
});
test("only accounts made since the start, and in the last week, are asked about", () => {
  const ago = (h) => new Date(Date.now() - h * 3600_000).toISOString();
  const s = server(ago(48));
  assert.equal(s.mayBeNewRegistration(ago(1), ago(1)), true);
  assert.equal(s.mayBeNewRegistration(ago(49), ago(1)), false); // made before measuring began
  assert.equal(s.mayBeNewRegistration(undefined, undefined), false);
  assert.equal(s.mayBeNewRegistration(ago(1), undefined), false); // address not confirmed
  const old = server(ago(1000));
  assert.equal(old.mayBeNewRegistration(ago(24 * 5), ago(1)), true); // confirmed late
  assert.equal(old.mayBeNewRegistration(ago(24 * 5), ago(24 * 5)), false); // settled: stops asking after two days
  assert.equal(old.mayBeNewRegistration(ago(24 * 8), ago(1)), false);
  assert.equal(server(undefined).mayBeNewRegistration(ago(1), ago(1)), false);
});

const PHONE = "Mozilla/5.0 (Linux; Android 14; CUBOT X70) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36";
const req = (h = {}, body = "{}") => new Request("https://chavrusalink.com/api/attribution/visit", { method: "POST", body,
  headers: { origin: "https://chavrusalink.com", host: "chavrusalink.com", "user-agent": PHONE, ...h } });
test("other sites, crawlers and link previews are not counted", async () => {
  const { fromOwnPage, smallJson } = server("2026-01-01");
  assert.equal(fromOwnPage(req()), true);
  assert.equal(fromOwnPage(req({ origin: "https://evil.example" })), false);
  assert.equal(fromOwnPage(req({ origin: "null" })), false);
  assert.equal(fromOwnPage(req({ "sec-fetch-site": "cross-site" })), false);
  for (const ua of ["", "WhatsApp/2.23.20.0 A", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "facebookexternalhit/1.1", "curl/8.4.0", "Mozilla/5.0 HeadlessChrome/130.0"])
    assert.equal(fromOwnPage(req({ "user-agent": ua })), false, ua);
  assert.equal(await smallJson(req({}, "[1]")), null);
  assert.equal(await smallJson(req({}, "{")), null);
  assert.equal(await smallJson(req({}, JSON.stringify({ source: "x".repeat(600) }))), null);
});

class Store { m = new Map(); getItem(k) { return this.m.get(k) ?? null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } }
/** A browser: `tab()` opens a page in a new tab that shares localStorage, as a confirmation link does. */
function browser({ answer = () => ({ done: true }), blocked = false } = {}) {
  const local = new Store(), sent = [], clock = { ahead: 0 };
  const Clock = class extends Date { static now() { return Date.now() + clock.ahead; } };
  return { local, sent, clock, tab(search = "") {
    const session = blocked ? { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } } : new Store();
    const location = { search };
    const api = load("src/lib/attribution/browser.ts", { "@/lib/attribution/tags": tags }, { localStorage: blocked ? session : local, sessionStorage: session, navigator: {}, window: { location }, Date: Clock,
      fetch: async (path, o) => { sent.push([path.split("/").pop(), JSON.parse(o.body)]); return { ok: true, json: async () => answer() }; } });
    return { ...api, session, go: (s) => { location.search = s; api.countVisit(); } };
  } };
}
const AD = "?utm_source=whatsapp&utm_medium=social&utm_campaign=launch&utm_content=social-square";

test("a visit counts once per tab: not on reload, on later pages or without an advertisement", () => {
  const b = browser(), t = b.tab();
  t.go(AD); t.go(AD); t.go(""); t.go(AD);
  assert.deepEqual(b.sent, [["visit", { source: "whatsapp", medium: "social", content: "social-square" }]]);
  t.go("?utm_source=collive&utm_medium=print&utm_content=mag-full");
  assert.equal(b.sent.length, 2);
  b.tab().go("");
  assert.equal(b.sent.length, 2);
});
test("Google sign-up keeps its source in the same tab and is asked about once", async () => {
  const b = browser(), t = b.tab();
  t.go(AD); await t.countRegistration(); await t.countRegistration();
  assert.deepEqual(b.sent.slice(1), [["registration", { source: "whatsapp" }]]);
});
test("email sign-up keeps its source for the confirmation link's tab, then forgets it", async () => {
  const b = browser(), t = b.tab();
  t.go(AD); t.keepSourceForConfirmation();
  assert.deepEqual(Object.keys(JSON.parse(b.local.getItem("cl_ad_wait"))), ["source", "until"]);
  await b.tab().countRegistration();
  assert.deepEqual(b.sent.at(-1), ["registration", { source: "whatsapp" }]);
  assert.equal(b.local.m.size, 0);
});
test("both notes last 24 hours, are never used after, and the next page erases them", async () => {
  const b = browser(), t = b.tab(), HOUR = 3600_000;
  t.go(AD); t.keepSourceForConfirmation();
  b.clock.ahead = 23.9 * HOUR; t.eraseExpired();
  assert.ok(t.session.getItem("cl_ad") && b.local.getItem("cl_ad_wait"));
  b.clock.ahead = 24.1 * HOUR; t.eraseExpired();
  assert.equal(t.session.m.size + b.local.m.size, 0);
  assert.equal(b.sent.length, 1); // erasing sends nothing
  // Even if nothing erased them first, an old note is not used.
  b.clock.ahead = 0; const u = b.tab(); u.go(AD); u.keepSourceForConfirmation(); b.clock.ahead = 25 * HOUR;
  await u.countRegistration();
  assert.deepEqual(b.sent.at(-1), ["registration", { source: null }]);
});
test("a note that was edited, or that claims to last longer, is erased and not used", () => {
  for (const bad of ["{", "null", "7", '{"source":"flyer"}', JSON.stringify({ source: "flyer", until: Date.now() + 9e9 })]) {
    const b = browser(); b.local.setItem("cl_ad_wait", bad); b.tab().eraseExpired();
    assert.equal(b.local.m.size, 0, bad);
  }
});
test("ordinary browsing stores nothing and sends nothing", () => {
  const b = browser(), t = b.tab();
  for (const s of ["", "?next=/browse", "?q=shabbos&page=2", "?utm_medium=social", "?utm_source="]) { t.go(s); t.eraseExpired(); }
  t.keepSourceForConfirmation(); t.forgetCountedAccount();
  assert.equal(b.sent.length + b.local.m.size + t.session.m.size, 0);
});
test("an unfinished registration is asked about again; a second account in the tab is counted too", async () => {
  let done = false; const b = browser({ answer: () => ({ done }) }), t = b.tab();
  await t.countRegistration(); done = true; await t.countRegistration(); await t.countRegistration();
  assert.equal(b.sent.length, 2);
  t.forgetCountedAccount(); await t.countRegistration();
  assert.equal(b.sent.length, 3);
});
test("blocked storage breaks nothing and counts nothing", async () => {
  const b = browser({ blocked: true }), t = b.tab();
  t.go(AD); t.keepSourceForConfirmation(); await t.countRegistration(); t.forgetCountedAccount();
  assert.deepEqual(b.sent, []);
});

/** The two endpoints with their collaborators replaced. */
function route(name, { start = "2026-01-01", user = { id: "u1" }, result = "counted", error = null } = {}) {
  const calls = [], logs = [];
  class NextResponse extends Response { static json(v, i) { return new NextResponse(JSON.stringify(v), i); } }
  const mod = load(`src/app/api/attribution/${name}/route.ts`, {
    "next/server": { NextResponse }, "@/lib/attribution/tags": tags, "@/lib/attribution/server": server(start),
    "@/lib/supabase/server": { createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }) },
    "@/lib/supabase/admin": { createAdminClient: () => ({ rpc: async (...a) => { calls.push(plain(a)); return { data: result, error }; } }) },
  }, { console: { error: (...a) => logs.push(a.join(" ")) } });
  return { calls, logs, post: (body, h) => mod.POST(req(h, JSON.stringify(body))) };
}
test("visit endpoint: known labels only, same answer whether counted or not", async () => {
  const r = route("visit");
  assert.equal((await r.post({ source: "whatsapp", medium: "social", content: "Moshe" })).status, 204);
  assert.deepEqual(r.calls, [["attribution_add_visit", { p_source: "whatsapp", p_medium: "social", p_content: "other" }]]);
  assert.equal((await r.post({ source: "whatsapp" }, { origin: "https://evil.example" })).status, 204);
  assert.equal(r.calls.length, 1);
});
test("registration endpoint: the account comes from the session, never from the request", async () => {
  const r = route("registration");
  assert.deepEqual(await (await r.post({ source: "collive", user: "someone-else", p_user: "x" })).json(), { done: true });
  assert.equal(r.calls[0][1].p_user, "u1"); assert.equal(r.calls[0][1].p_source, "collive");
  await r.post({ source: null }); assert.equal(r.calls[1][1].p_source, "direct");
  assert.deepEqual(await (await route("registration", { result: "not_yet" }).post({})).json(), { done: false });
  const out = route("registration", { user: null });
  assert.equal((await out.post({ source: "collive" })).status, 401); assert.equal(out.calls.length, 0);
});
test("a failure is logged without the source or the account", async () => {
  const r = route("registration", { error: { code: "42883", message: "collive u1" } });
  assert.equal((await r.post({ source: "collive" })).status, 503);
  assert.doesNotMatch(r.logs.join(), /collive|u1/);
});
test("switched off, both endpoints are 404 and touch nothing", async () => {
  for (const n of ["visit", "registration"]) { const r = route(n, { start: undefined }); r.off = await route(n, { start: "" }).post({ source: "flyer" }); assert.equal(r.off.status, 404); assert.equal(r.calls.length, 0); }
});

test("the source is never put in a cookie, an address, the sign-up details or a profile", () => {
  const files = ["src/lib/attribution/browser.ts", "src/lib/attribution/server.ts", "src/components/AdTotals.tsx", "src/app/api/attribution/visit/route.ts", "src/app/api/attribution/registration/route.ts"];
  for (const f of files) assert.doesNotMatch(read(f), /document\.cookie|cookies\(|Set-Cookie|updateUser|\.from\(|x-forwarded-for|randomUUID/i, f);
  const signup = read("src/app/[locale]/signup/page.tsx");
  assert.match(signup, /data: \{ locale, age_confirmed: true \}/);
  for (const f of ["src/lib/auth-return.ts", "src/app/auth/callback/route.ts", "src/components/GoogleSignInButton.tsx"]) assert.doesNotMatch(read(f), /attribution|utm_/, f);
  assert.match(read("src/components/SessionNav.tsx"), /\{attribution && <AdTotals/);
  assert.match(read("src/components/NavBar.tsx"), /attribution=\{Boolean\(process\.env\.ATTRIBUTION_START\)\}/);
});
const { summarise, reportMonths } = load("src/lib/attribution/report.ts", { "@/lib/attribution/tags": tags });
const row = (section, month, source, visits, registrations = null, content = null) => ({ section, month, source, content, visits, registrations });
test("every total on the page is a sum of rows already shown, so subtracting gives back only what is shown", () => {
  const rows = [
    row("source", "2026-11-01", "whatsapp", 40, 10), row("source", "2026-11-01", "flyer", 0, 0), row("source", "2026-11-01", "direct", 0, 15),
    row("source", "2026-12-01", "whatsapp", 25, null), row("source", "2026-12-01", "collive", 25, null), row("source", "2026-12-01", "direct", 0, null),
    row("ad", "2026-11-01", "whatsapp", 40, null, "story"), row("held", null, null, 3)];
  const all = summarise(rows, null), parts = reportMonths(rows).map((m) => summarise(rows, m));
  assert.deepEqual(plain(reportMonths(rows)), ["2026-12-01", "2026-11-01"]);
  assert.equal(all.totalVisits, parts.reduce((n, p) => n + p.totalVisits, 0));
  assert.equal(all.totalVisits, 90);
  assert.equal(all.totalRegistrations, 25); // December adds nothing: it is withheld, not hinted at
  assert.equal(parts[0].totalRegistrations, null); assert.equal(parts[0].registrations.length, 0);
  assert.deepEqual(plain(parts[0].leading), ["collive", "whatsapp"]);
  assert.deepEqual(plain(all.leading), ["whatsapp"]);
  assert.ok(!all.visits.some((l) => l.source === "direct"));
  assert.deepEqual(plain(summarise([], null).leading), []);
});
test("every outlet and advertisement has a proper name", () => {
  const src = read("src/lib/attribution/tags.ts"), a = JSON.parse(read("messages/en.json")).Admin;
  const set = (n) => [...src.match(new RegExp(`const ${n} = new Set\\(\\[([\\s\\S]*?)\\]\\)`))[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  for (const s of set("SOURCES")) assert.ok(tags.OUTLET_NAMES[s] || a.visitsSources[s], s);
  for (const c of set("CONTENTS")) assert.ok(a.visitsAds[c], c);
  assert.equal(tags.OUTLET_NAMES.collive, "COLlive"); assert.equal(tags.OUTLET_NAMES.whatsapp, "WhatsApp");
});
test("admin wording exists in every language", () => {
  const keys = (l) => { const a = JSON.parse(read(`messages/${l}.json`)).Admin; return [...Object.keys(a).filter((k) => k.startsWith("visits")), ...Object.keys(a.visitsSources), ...Object.keys(a.visitsAds)].sort(); };
  assert.equal(JSON.parse(read("messages/en.json")).Admin.visitsTitle, "Advertising & Referrals");
  for (const l of ["he", "fr", "es"]) assert.deepEqual(keys(l), keys("en"));
});
test("the Privacy Policy carries the approved wording exactly, in every language", () => {
  const md = read("docs/wording-proposals/visitor-attribution-privacy.md").replace(/\r\n/g, "\n");
  for (const [l, name] of [["en", "English"], ["he", "עברית"], ["fr", "Français"], ["es", "Español"]]) {
    const policy = read(`src/content/legal/${l}.ts`);
    const paragraph = md.split(`### ${name}\n`)[1].split("\n")[0];
    const sentence = md.match(new RegExp(`^\\| ${name} \\| (.*) \\|$`, "m"))[1];
    assert.ok(paragraph.length > 500 && policy.includes(JSON.stringify(paragraph)), l);
    assert.ok(policy.includes(JSON.stringify(sentence)), l);
  }
});
test("no update or delete in the migration lacks a where: Supabase's API refuses those, and a plain PostgreSQL does not", () => {
  const code = read("supabase/migrations/0080_visitor_attribution.sql").replace(/--.*$/gm, "");
  const statements = code.split(";").filter((s) => /\b(update\s+public\.|delete\s+from)/i.test(s));
  assert.equal(statements.length, 3);
  for (const s of statements) assert.match(s, /\bwhere\b/i);
});
