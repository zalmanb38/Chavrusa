// Run with node --test scripts/test-seo.mjs.
//
// The sitemap, the metadata every public page builds, the home page's
// structured data and proxy ordering. See check-seo-http.mjs for redirects.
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
const sitemap = load("app/sitemap", { "@/i18n/routing": routing, "@/lib/seo": seo, "@/lib/library/sitemap": { libraryPaths: () => [] },
  "@/content/endorsements/entries": { ENDORSEMENTS: [] } }).default;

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
  const card = m.openGraph.images[0];
  assert.match(card.url, /^\/og-image\.png\?v=\d+$/);
  assert.match(card.alt, /Find a Chavrusa/);
  assert.equal(m.twitter.images[0].url, card.url);
  assert.equal(m.twitter.images[0].alt, card.alt);
  // The declared size is the real one (PNG header: width at 16, height at 20),
  // and the file stays small enough for WhatsApp to fetch.
  const png = readFileSync(new URL("../public/og-image.png", import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [card.width, card.height]);
  assert.ok(png.length < 300 * 1024, "share card under 300 KB");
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

test("the proxy keeps the auth-callback bypass and runs the age gate after the redirect", () => {
  const src = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  assert.match(src, /isAuthCallback\s*\? NextResponse\.next\(\)\s*: handleI18nRouting\(request\)/);
  assert.ok(src.indexOf("handleI18nRouting(request") < src.indexOf("age_confirmations"));
});
