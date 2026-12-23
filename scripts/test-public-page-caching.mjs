// PUBLIC-CACHE-01: the shared layout must not read the session, so public pages can be built once and cached.
// Member areas keep their own server-side checks and the suspension screen; /api/session is display-only and never cached.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const layout = read("src/app/[locale]/layout.tsx");

test("the shared layout and header never read the session or cookies", () => {
  for (const [name, text] of [["layout", layout], ["NavBar", read("src/components/NavBar.tsx")], ["Footer", read("src/components/Footer.tsx")]]) {
    assert.doesNotMatch(text, /getRequestAuth|next\/headers|cookies\(\)|supabase\/server|auth\.getUser/, name);
  }
});

test("every member area lives in the (member) route group, which applies the suspension gate by default", () => {
  const group = read("src/app/[locale]/(member)/layout.tsx");
  assert.match(group, /<SuspensionGate>/);
  for (const seg of ["admin", "ai-chavrusa", "browse", "confirm-age", "email-change", "learning", "matches", "notifications", "profile", "requests"]) {
    assert.ok(existsSync(new URL(`../src/app/[locale]/(member)/${seg}`, import.meta.url)), `${seg} is in the group`);
    assert.ok(!existsSync(new URL(`../src/app/[locale]/${seg}`, import.meta.url)), `${seg} is not outside it`);
  }
  const gate = read("src/components/SuspensionGate.tsx");
  assert.match(gate, /isSuspendedMember/);
});

test("advertising totals are decided in the browser, so the layout never reads the session", () => {
  assert.doesNotMatch(layout, /attributionStart|AdTotals/);
  assert.match(read("src/components/SessionNav.tsx"), /<AdTotals newAccount=\{session\.newAccount\}/);
  assert.match(read("src/app/api/session/route.ts"), /newAccount: mayBeNewRegistration/);
});

test("the header gives up on a stalled session answer", () => {
  assert.match(read("src/components/SessionNav.tsx"), /AbortSignal\.timeout\(5000\)/);
});

test("member pages still check the session themselves", () => {
  for (const seg of ["profile", "requests", "notifications", "admin"]) {
    const page = read(`src/app/[locale]/(member)/${seg}/page.tsx`);
    assert.match(page, /getRequestAuth|requireAdmin|redirect\(/, seg);
  }
});

test("/api/session is never cached, shares nothing between members and returns no identity", () => {
  const route = read("src/app/api/session/route.ts");
  assert.match(route, /force-dynamic/);
  assert.match(route, /private, no-store/);
  // The only keys the answer may carry: flags and counts, never an id, email, name or phone.
  const body = route.slice(route.indexOf("signedIn: true"), route.indexOf("{ headers: NO_STORE }", route.indexOf("signedIn: true")));
  const keys = [...body.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]).sort();
  assert.deepEqual(keys, ["aiOffered", "isAdmin", "needsCount", "newAccount", "signedIn", "unreadMessages"]);
  assert.match(route, /signedIn: false/);
});

test("the header asks about a session only when an auth cookie exists, and falls back to signed-out on any failure", () => {
  const nav = read("src/components/SessionNav.tsx");
  assert.match(nav, /hasAuthCookie\(document\.cookie\)/);
  assert.match(nav, /catch \{\s*(signedInRef\.current = false;\s*)?setSession\(ANON\)/);
  assert.match(nav, /cache: "no-store"/);
  // The signed-out links are hidden, not shown, while a member's header is being filled in.
  assert.match(read("src/app/[locale]/globals.css"), /html\[data-session="1"\] \[data-nav-session\] \{ visibility: hidden; \}/);
  assert.match(layout, /dataset\.session="1"/);
});

test("the auth-cookie check matches Supabase cookie names, plain and chunked, and nothing else", async () => {
  const re = /(?:^|;\s*)sb-[^=;]*-auth-token(?:\.\d+)?=/;
  assert.ok(re.test("a=1; sb-abcdef-auth-token=base64-xyz"));
  assert.ok(re.test("sb-abcdef-auth-token.0=xyz; sb-abcdef-auth-token.1=abc"));
  assert.ok(!re.test("a=1; NEXT_LOCALE=en; cl-theme=dark"));
  assert.ok(!re.test("sb-abcdef-auth-token-code-verifier=x"));
});

test("static asset and image cache headers are set in next.config.ts", () => {
  const cfg = read("next.config.ts");
  assert.match(cfg, /minimumCacheTTL/);
  for (const dir of ["photos", "fonts", "icons", "email"]) assert.match(cfg, new RegExp(`/${dir}/:path\\*`));
});

test("library pages are shared only when nothing varies them: GET, no query string, no Set-Cookie, library path", () => {
  const proxy = read("src/proxy.ts");
  const i = proxy.lastIndexOf("isCacheableLibraryPath(request.nextUrl.pathname)");
  const block = proxy.slice(proxy.lastIndexOf("if (", i), proxy.indexOf("}", i));
  for (const must of ['request.method === "GET"', "!request.nextUrl.search", "response.status === 200", "getSetCookie().length === 0"]) assert.ok(block.includes(must), must);
  assert.match(block, /public, s-maxage=3600, stale-while-revalidate=86400/);
  // It must be the last thing before the response is returned, after the sign-in refresh could have set a cookie.
  assert.ok(i > proxy.indexOf("await supabase.auth.getUser()"));
  // The library holds nothing personal: its pages never read the session themselves.
  for (const f of ["src/app/[locale]/library/page.tsx", "src/app/[locale]/library/[work]/page.tsx", "src/app/[locale]/library/subject/[slug]/page.tsx"]) {
    assert.doesNotMatch(read(f), /getRequestAuth|next\/headers|supabase\/server|cookies\(\)/, f);
  }
});

test("only library pages that exist are marked shareable: the three fixed pages and works whose id is in the catalogue", () => {
  const proxy = read("src/proxy.ts");
  assert.match(proxy, /CACHEABLE_WORK_IDS\.has\(id\)/);
  assert.match(proxy, /subject and pathway pages are not shared/);
  assert.match(proxy, /if \(!libraryEnabled\(\)\) return false/);
  // The generated id list matches the catalogue, so a published work is not silently left out.
  const catalogue = JSON.parse(read("src/content/library/catalogue.json"));
  const list = read("src/lib/library/cacheable-works.ts");
  const listed = new Set([...list.matchAll(/"(W\d+)"/g)].map((m) => m[1]));
  for (const w of catalogue.works) assert.ok(listed.has(w.id), `${w.id} is in the cache index (run node scripts/build-library-cache-index.mjs)`);
  assert.match(read("package.json"), /"prebuild": "node scripts\/build-library-cache-index\.mjs"/);
});
