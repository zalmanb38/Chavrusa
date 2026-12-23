// Duplicate detection: the validator refuses a second resource for the same address, however it is spelled.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLib } from "./library-ts.mjs";

const val = loadLib("validate");
const cat = JSON.parse(readFileSync(new URL("../src/content/library/catalogue.json", import.meta.url), "utf8"));

test("canonicalUrl treats spelling variants as one address", () => {
  const c = val.canonicalUrl;
  assert.equal(c("https://www.Sefaria.org/Genesis.1/"), c("https://sefaria.org/Genesis.1"));
  assert.equal(c("https://example.org/a%D7%91"), c("https://example.org/a\u05d1"));
  assert.equal(c("https://example.org/p?b=2&a=1&utm_source=x#top"), c("https://example.org/p?a=1&b=2"));
  assert.notEqual(c("https://example.org/p?id=1"), c("https://example.org/p?id=2"));
  assert.notEqual(c("https://example.org/a"), c("https://example.org/b"));
  const article = c("https://www.chabad.org/library/article_cdo/aid/1/jewish/Name.htm");
  assert.equal(article, c("https://beta.chabad.org/library/article_cdo/aid/1/jewish/Other-Name.htm"));
  assert.equal(article, c("https://www.chabad.org/library/article_cdo/aid/1"));
  assert.notEqual(article, c("https://www.chabad.org/library/article_cdo/aid/12/jewish/Name.htm"));
  assert.equal(c("https://m.youtube.com/playlist?list=A"), c("https://www.youtube.com/playlist?list=A"));
  assert.notEqual(c("https://www.youtube.com/playlist?list=A"), c("https://www.youtube.com/playlist?list=a"));
  assert.equal(c("https://podcasts.apple.com/us/podcast/id1?uo=4"), c("https://podcasts.apple.com/us/podcast/id1"));
});

test("the validator rejects a second resource at a re-spelled address", () => {
  const p = JSON.parse(JSON.stringify(cat));
  assert.deepEqual(val.validateProjection(p, { requireRelease: true }).filter((e) => e.includes("same address")), []);
  const first = p.resources.find((r) => r.url.startsWith("https://www.") || r.url.startsWith("https://"));
  const twin = { ...JSON.parse(JSON.stringify(first)), id: "R99999", url: first.url.replace("https://", "https://www.").replace("https://www.www.", "https://www.") + "/" };
  p.resources.push(twin);
  assert.ok(val.validateProjection(p, { requireRelease: true }).some((e) => e.includes("R99999: same address as")));
});
