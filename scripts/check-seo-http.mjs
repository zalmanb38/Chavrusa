// Run against a local Next server with AI disabled and synthetic Supabase settings.
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const origin = new URL(process.argv[2] ?? "http://127.0.0.1:3000");
assert.equal(origin.hostname, "127.0.0.1");

async function check(path, status, headers = {}, destination) {
  const response = await fetch(new URL(path, origin), { headers, redirect: "manual" });
  const html = await response.text();
  assert.equal(response.status, status, path);
  if (destination) {
    const url = new URL(response.headers.get("location"), origin);
    assert.equal(url.pathname + url.search, destination, path);
  }
  console.log(status, path, destination ?? "");
  return { html, headers: response.headers };
}

await check("/zz", 307, {}, "/en/zz");
for (const path of ["/en/zz", "/en/seo-ai-01-missing", "/en/library/seo-ai-01-missing", "/en/ai-chavrusa"]) {
  await check(path, 404);
}
const country = (code) => ({ "x-vercel-ip-country": code });
await check("/", 307, {}, "/en");
for (const [code, locale] of [["IL", "he"], ["FR", "fr"], ["US", "en"]]) {
  await check("/privacy?utm_source=test", 307, country(code), "/" + locale + "/privacy?utm_source=test");
}
await check("/", 307, { ...country("IL"), cookie: "NEXT_LOCALE=es" }, "/es");
for (const locale of ["en", "he", "fr", "es"]) {
  const { html } = await check("/" + locale, 200, country(locale === "he" ? "FR" : "IL"));
  assert.ok(html.includes('rel="canonical" href="https://chavrusalink.com/' + locale + '"'));
  assert.ok(html.includes('lang="' + locale + '"'));
}
const profile = await check("/en/profile", 307, {}, "/en/login");
assert.match(profile.headers.get("x-robots-tag") ?? "", /noindex/);
const browse = await check("/en/browse", 200);
assert.match(browse.html, /<meta name="robots" content="noindex/);

const sitemap = await check("/sitemap.xml", 200);
const xml = new JSDOM(sitemap.html, { contentType: "application/xml" }).window.document;
const entries = new Map();
for (const entry of xml.querySelectorAll("url")) {
  const url = entry.querySelector("loc").textContent;
  assert.match(url, /^https:\/\/chavrusalink\.com\/(en|fr|he|es)(\/[^?#]*)?$/);
  assert.doesNotMatch(url, /\/(admin|profile|matches|requests|browse|learning|ai-chavrusa)(\/|$)/);
  assert.ok(!entries.has(url), url);
  const links = [...entry.getElementsByTagNameNS("http://www.w3.org/1999/xhtml", "link")];
  const alternates = Object.fromEntries(links.map(link => [link.getAttribute("hreflang"), link.getAttribute("href")]));
  assert.deepEqual(Object.keys(alternates).sort(), ["en", "es", "fr", "he", "x-default"]);
  assert.equal(alternates["x-default"], alternates.en);
  assert.equal(alternates[new URL(url).pathname.split("/")[1]], url);
  entries.set(url, alternates);
}
assert.ok(entries.has("https://chavrusalink.com/en/library"));
for (const links of entries.values()) {
  for (const url of Object.values(links)) assert.deepEqual(entries.get(url), links, url);
}
console.log(entries.size, "reciprocal sitemap entries");
