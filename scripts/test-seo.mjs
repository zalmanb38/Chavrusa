// Run with node --test scripts/test-seo.mjs.
//
// The sitemap, the metadata every public page builds, the home page's
// structured data and the conditional permanent redirect from the bare
// domain. Synthetic requests only; nothing here touches a network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const SITE = "https://chavrusalink.com";
const LOCALES = ["en", "he", "fr", "es"];
const msgs = Object.fromEntries(LOCALES.map((l) =>
  [l, JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8"))]));

function load(path, requires) {
  const source = readFileSync(new URL(`../src/${path}.ts`, import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  runInNewContext(js, { module: mod, exports: mod.exports, URL, Headers, Response,
    require: (name) => {
      assert.ok(Object.hasOwn(requires, name), `unexpected import ${name}`);
      return requires[name];
    } });
  return mod.exports;
}

const routing = { locales: LOCALES, defaultLocale: "en" };
const seo = load("lib/seo", { "@/lib/site": { SITE_URL: SITE }, "@/i18n/routing": routing });
// The library adds sitemap paths only once it is public; until then none.
const sitemap = load("app/sitemap", { "@/i18n/routing": routing, "@/lib/seo": seo, "@/lib/library/sitemap": { libraryPaths: () => [] } }).default;

test("the sitemap lists 28 localized pages, none of them Browse or Log in", () => {
  const entries = sitemap();
  assert.equal(entries.length, 28);
  const urls = entries.map((e) => e.url);
  assert.equal(new Set(urls).size, 28);
  assert.ok(!urls.some((u) => /\/(browse|login)$/.test(u)));
  assert.ok(urls.includes(`${SITE}/he/signup`));
  assert.ok(urls.includes(`${SITE}/fr/about`) && urls.includes(`${SITE}/es`));
  assert.ok(entries.every((e) => e.lastModified === undefined));
});

test("every sitemap entry carries reciprocal alternates and x-default", () => {
  const entries = sitemap();
  const byUrl = new Map(entries.map((e) => [e.url, e]));
  for (const entry of entries) {
    const langs = entry.alternates.languages;
    assert.equal(Object.keys(langs).sort().join(), "en,es,fr,he,x-default");
    assert.equal(langs["x-default"], langs.en);
    for (const [lang, href] of Object.entries(langs)) {
      if (lang === "x-default") continue;
      assert.ok(byUrl.has(href), `${href} is listed`);
      assert.equal(byUrl.get(href).alternates.languages[LOCALES.find((l) => entry.url.includes(`/${l}`) && entry.url.startsWith(`${SITE}/${l}`))], entry.url);
    }
  }
});

test("page metadata: canonical, hreflang, share card and title pattern", () => {
  const m = seo.pageMetadata({ locale: "fr", path: "/about", title: "T", description: "D" });
  assert.equal(m.title, "T | Chavrusa Link");
  assert.equal(m.alternates.canonical, `${SITE}/fr/about`);
  assert.equal(m.alternates.languages.es, `${SITE}/es/about`);
  assert.equal(m.alternates.languages["x-default"], `${SITE}/en/about`);
  assert.equal(m.openGraph.url, `${SITE}/fr/about`);
  assert.equal(m.openGraph.locale, "fr_FR");
  assert.equal([...m.openGraph.alternateLocale].sort().join(), "en_US,es_ES,he_IL");
  assert.equal(m.openGraph.images[0].url, "/og-image.png");
  assert.equal(m.twitter.description, "D");
  assert.equal(m.robots, undefined);
  const home = seo.pageMetadata({ locale: "en", path: "", title: "Whole", description: "D", fullTitle: true });
  assert.equal(JSON.stringify(home.title), '{"absolute":"Whole"}');
  assert.equal(home.alternates.canonical, `${SITE}/en`);
  const hidden = seo.pageMetadata({ locale: "he", path: "/browse", title: "T", description: "D", noindex: true });
  assert.equal(JSON.stringify(hidden.robots), '{"index":false,"follow":true}');
});

test("every locale has a unique title and description for each page", () => {
  const keys = ["home", "about", "browse", "contact", "signup", "privacy", "terms", "safety"];
  for (const l of LOCALES) {
    const meta = msgs[l].Meta;
    const titles = keys.map((k) => meta[`${k}Title`]);
    const descriptions = keys.map((k) => meta[`${k}Description`]);
    for (const v of [...titles, ...descriptions]) assert.ok(typeof v === "string" && v.length >= 5, `${l} copy`);
    assert.equal(new Set(titles).size, keys.length, `${l} titles are distinct`);
    assert.equal(new Set(descriptions).size, keys.length, `${l} descriptions are distinct`);
    assert.ok(titles.every((t) => t.length <= 70), `${l} titles stay short`);
    assert.ok(!/torah study partners/i.test(titles.join(" ")));
  }
  assert.equal(msgs.en.Meta.homeTitle, "Find a Chavrusa Online or In Person | Chavrusa Link");
  assert.ok(msgs.he.Meta.homeDescription.startsWith("מצאו את החברותא המתאימה ללימוד גמרא"));
  assert.ok(msgs.fr.Meta.contactDescription.includes("\u00a0?"), "French keeps its non-breaking space");
});

test("structured data: Organization and WebSite, nothing invented", () => {
  const data = seo.homeStructuredData("he", "Desc");
  const types = data["@graph"].map((n) => n["@type"]);
  assert.equal(types.join(), "Organization,WebSite");
  const json = JSON.stringify(data);
  assert.ok(!/sameAs|alternateName|SearchAction|potentialAction/.test(json));
  assert.equal(data["@graph"][0].logo, `${SITE}/icon.png`);
  assert.equal(data["@graph"][1].inLanguage, "he");
});

// ── the conditional permanent redirect ────────────────────────────────────
function fakeNext() {
  class Res {
    constructor(status, headers) { this.status = status; this.headers = new Headers(headers); }
    static redirect(location, status = 307) { return new Res(status, { location }); }
  }
  return { NextResponse: Res };
}
const { NextResponse } = fakeNext();
const { permanentDefaultRedirect } = load("lib/locale-redirect", { "next/server": { NextResponse } });
const req = (headers = {}, cookies = [], method = "GET") => ({
  method, headers: new Headers(headers), cookies: { has: (n) => cookies.includes(n) } });
const i18n = (location = "/en", extra = {}) => new NextResponse(307, { location, ...extra });

test("no language signal: 308, same Location, query kept, uncacheable", () => {
  const out = permanentDefaultRedirect(req(), i18n("/en?utm_source=x&ref=1"));
  assert.equal(out.status, 308);
  assert.equal(out.headers.get("location"), "/en?utm_source=x&ref=1");
  assert.equal(out.headers.get("cache-control"), "private, no-store");
  assert.match(out.headers.get("vary"), /Accept-Language/);
});

test("any language signal keeps the temporary redirect", () => {
  const he = i18n("/he");
  assert.equal(permanentDefaultRedirect(req({ "accept-language": "he" }), he), he);
  const withCookie = i18n("/fr");
  assert.equal(permanentDefaultRedirect(req({}, ["NEXT_LOCALE"]), withCookie), withCookie);
});

test("everything that is not a plain redirect passes through untouched", () => {
  const ok = new NextResponse(200, {});
  assert.equal(permanentDefaultRedirect(req(), ok), ok);
  const post = i18n("/en");
  assert.equal(permanentDefaultRedirect(req({}, [], "POST"), post), post);
  const noLocation = new NextResponse(307, {});
  assert.equal(permanentDefaultRedirect(req(), noLocation), noLocation);
});

test("cookies set by the original redirect are carried over", () => {
  const out = permanentDefaultRedirect(req(), i18n("/en", { "set-cookie": "NEXT_LOCALE=en; Path=/" }));
  assert.equal(out.status, 308);
  assert.match(out.headers.get("set-cookie"), /NEXT_LOCALE=en/);
});

test("the proxy keeps the auth-callback bypass and runs the age gate after the redirect", () => {
  const src = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  assert.match(src, /startsWith\("\/auth\/"\)\s*\n?\s*const response = isAuthCallback|isAuthCallback\s*\n\s*\? NextResponse\.next\(\)\s*\n\s*: permanentDefaultRedirect\(request, handleI18nRouting\(request\)\)/);
  assert.ok(src.indexOf("permanentDefaultRedirect(request") < src.indexOf("age_confirmations"));
});
