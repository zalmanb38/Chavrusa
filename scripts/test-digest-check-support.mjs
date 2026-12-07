// Run with node --test scripts/test-digest-check-support.mjs.
// The helpers behind the digest's signed-in checks: what they print, and what
// they must never print. No stack needed.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  annotation, describePage, isLoopbackUrl, listNames, makeRedactor, summarize, syntheticNames, textSnippet,
} from "./digest-check-support.mjs";

test("only addresses on this machine count as loopback", () => {
  for (const ok of ["http://127.0.0.1:54321", "http://localhost:3000/x", "http://[::1]:8080", "https://127.0.0.1"])
    assert.ok(isLoopbackUrl(ok), ok);
  for (const bad of ["https://example.com", "http://127.0.0.1.evil.example", "http://0.0.0.0:80",
    "http://192.168.1.5", "ftp://localhost", "localhost:3000", "", undefined, "http://[::2]"])
    assert.ok(!isLoopbackUrl(bad), String(bad));
});

test("keys, JWTs and session cookies never survive redaction", () => {
  const service = "service-key-0123456789";
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.c2lnbmF0dXJlLXZhbHVl";
  const redact = makeRedactor([service, "anon-key-abcdefghij", undefined, "short"]);
  const text = `key ${service} anon-key-abcdefghij token ${jwt} cookie sb-127-auth-token=base64-QWxhZGRpbjpvcGVuIHNlc2FtZQ12345; next=1 and sb-127-auth-token.1=chunkvalue`;
  const out = redact(text);
  for (const leaked of [service, "anon-key-abcdefghij", jwt, "QWxhZGRpbjpvcGVuIHNlc2FtZQ", "chunkvalue"])
    assert.ok(!out.includes(leaked), leaked);
  assert.ok(out.includes("next=1"), "ordinary text is left alone");
  assert.equal(redact("short stays, as does short"), "short stays, as does short", "too-short secrets are not matched");
});

test("a page's synthetic names are listed once each, in order of appearance", () => {
  const html = "<p>Synthetic Reader</p><li>Synthetic Included</li><li>Synthetic Earlier</li><b>Synthetic Included</b>";
  assert.deepEqual(syntheticNames(html), ["Synthetic Reader", "Synthetic Included", "Synthetic Earlier"]);
  assert.equal(listNames(html), "Synthetic Reader, Synthetic Included, Synthetic Earlier");
  assert.equal(listNames("<p>nobody</p>"), "no synthetic members");
});

test("page text is stripped of markup, scripts and styles and kept short", () => {
  const html = "<style>body{x:y}</style><script>secret()</script><h1>Confirm&nbsp;your age</h1><p>You must be   18</p>";
  assert.equal(textSnippet(html), "Confirm your age You must be 18");
  assert.equal(textSnippet("<p>" + "a".repeat(500) + "</p>", 20), "a".repeat(20) + "…");
});

test("a page description says what came back, with the text only when it is not a success", () => {
  assert.equal(describePage({ status: 200, ms: 31, html: "<p>fine</p>" }), "HTTP 200, 31 ms");
  assert.equal(
    describePage({ status: 307, location: "/en/confirm-age?next=%2Fen%2Fbrowse", ms: 12, html: "" }),
    "HTTP 307, redirecting to /en/confirm-age?next=%2Fen%2Fbrowse, 12 ms");
  assert.match(describePage({ status: 500, ms: 5, html: "<h1>Application error</h1>" }),
    /HTTP 500, 5 ms, page text begins "Application error"/);
});

test("an annotation is one safe line", () => {
  const line = annotation("Blocking, both directions", "first\nsecond: 100%");
  assert.ok(!line.includes("\n"));
  assert.equal(line, "::error title=Blocking%2C both directions::first%0Asecond: 100%25");
});

const NAMES = ["Edition ordering", "Ordinary Browse"];

test("a clean run is ok and lists every check as passed", () => {
  const r = summarize(NAMES, null, NAMES.map((name) => ({ name, ok: true, ms: 9 })));
  assert.equal(r.ok, true);
  assert.ok(r.lines.every((l) => l.includes("passed")));
  assert.match(r.markdown, /\| 1 \| Edition ordering \| passed \| 9 ms \|/);
});

test("one failure is reported with its reason and does not hide the others", () => {
  const r = summarize(NAMES, null, [{ name: NAMES[0], ok: false, detail: "expected HTTP 200, got HTTP 307" }, { name: NAMES[1], ok: true, ms: 4 }]);
  assert.equal(r.ok, false);
  assert.ok(r.lines[0].includes("FAILED") && r.lines[0].includes("HTTP 307"));
  assert.ok(r.lines[1].includes("passed"));
});

test("a failed setup lists every check as not run and says why", () => {
  const r = summarize(NAMES, "while trying to sign the reader in: HTTP 400", []);
  assert.equal(r.ok, false);
  assert.ok(r.lines[0].startsWith("SETUP FAILED") && r.lines[0].includes("sign the reader in"));
  assert.ok(r.rows.every((row) => row.status === "not run"));
});

test("a detail containing a table separator cannot break the summary table", () => {
  const r = summarize(["x"], null, [{ name: "x", ok: false, detail: "a | b\nc" }]);
  assert.ok(r.markdown.includes("a \\| b c"));
});
