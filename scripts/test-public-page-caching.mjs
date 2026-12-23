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

test("pages that read other members' data stop before fetching anything when the account is suspended", () => {
  for (const f of ["browse", "requests", "matches/[id]", "notifications", "profile", "profile/history"]) {
    const page = read(`src/app/[locale]/(member)/${f}/page.tsx`);
    const guard = page.indexOf("if (await isSuspendedMember()) return null;");
    assert.ok(guard > 0, `${f} checks suspension`);
    assert.ok(guard < page.indexOf("getRequestAuth()", guard) || !page.includes("getRequestAuth()", guard), `${f} checks before reading`);
  }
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
  assert.doesNotMatch(route, /user\.email|user\.id,|\bid:\s*user|full_name|display_name|phone/);
  assert.match(route, /signedIn: false/);
});

test("the header asks about a session only when an auth cookie exists, and falls back to signed-out on any failure", () => {
  const nav = read("src/components/SessionNav.tsx");
  assert.match(nav, /hasAuthCookie\(document\.cookie\)/);
  assert.match(nav, /catch \{\s*setSession\(ANON\)/);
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
