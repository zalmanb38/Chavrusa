// Run with node --test scripts/test-auth-recovery.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function load(path, dependencies) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, {
    URL,
    exports,
    require: (name) => {
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected import: ${name}`);
      return dependencies[name];
    },
  });
  return exports;
}

const paths = load("../src/lib/auth-return.ts", {
  "@/i18n/routing": { locales: ["en", "he", "fr", "es"] },
});

test("preserves local destinations, filter parameters, and the selected locale", () => {
  const path = "/fr/browse?topic=daf&city=New%20York#results";
  assert.equal(paths.authReturnPath(path), path);
  assert.equal(paths.localizedAuthPath(path, "he"), "/he/browse?topic=daf&city=New%20York#results");
  const callback = new URL(paths.authCallbackUrl("https://app.example", path, "he", "google"));
  assert.equal(callback.pathname, "/auth/callback");
  assert.equal(callback.searchParams.get("next"), path);
  assert.equal(callback.searchParams.get("flow"), "google");
  assert.equal(callback.searchParams.get("locale"), "he");
});

test("rejects external, malformed, and encoded redirect destinations", () => {
  for (const value of [
    "https://other.example",
    "javascript:alert(1)",
    "//other.example",
    "/\\other.example",
    "/%5cother.example",
    "/%2fother.example",
    "/%252fother.example",
    "/%255cother.example",
    "/%252e%252e/home",
    "/browse/%",
    "/browse%0a",
    "/browse\n",
    "/browse/../profile",
  ]) assert.equal(paths.authReturnPath(value), "/profile", value);
});

function callback({ exchange } = {}) {
  let linkLookups = 0;
  let linkUpdates = 0;
  const route = load("../src/app/auth/callback/route.ts", {
    "next/server": { NextResponse: { redirect: (destination) => new URL(destination) } },
    "@/lib/auth-return": paths,
    "@/lib/supabase/server": { createClient: async () => ({
      auth: { exchangeCodeForSession: exchange ?? (async () => ({ error: true })) },
    }) },
    "@/lib/supabase/admin": { createAdminClient: () => ({
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => {
          linkLookups += 1;
          return { data: null };
        } }) }),
        update: () => ({ eq: async () => { linkUpdates += 1; } }),
      }),
    }) },
  });
  return {
    request: (query) => route.GET({ url: `https://app.example/auth/callback?${query}` }),
    linkCounts: () => [linkLookups, linkUpdates],
  };
}

test("callback distinguishes known failures and keeps unknown legacy links generic", async () => {
  for (const [method, expected] of [
    ["google", "google"],
    ["confirmation", "confirmation"],
    ["unspecified", null],
  ]) {
    const destination = await callback().request(
      new URLSearchParams({ flow: method, locale: "he", next: "/browse?topic=daf", error_code: "otp_expired" }),
    );
    assert.equal(destination.pathname, "/he/login");
    assert.equal(destination.searchParams.get("flow"), expected);
    assert.equal(destination.searchParams.get("next"), "/browse?topic=daf");
    assert.equal(destination.searchParams.get("error"), "auth_callback_failed");
    assert.equal(destination.searchParams.has("error_code"), false);
    assert.ok(destination.href.endsWith("#"));
  }
});

test("a code exchange rejection preserves localized recovery and sanitizes the destination", async () => {
  const route = callback({ exchange: async () => { throw new Error("network"); } });
  const destination = await route.request(new URLSearchParams({
    code: "test-code", flow: "google", locale: "fr", next: "//other.example",
  }));
  assert.equal(destination.origin, "https://app.example");
  assert.equal(destination.pathname, "/fr/login");
  assert.equal(destination.searchParams.get("next"), "/profile");
});

test("exchanges the correct PKCE flow and preserves the account-linking notice", async () => {
  const route = callback({ exchange: async (code, options) => {
    assert.equal(code, "test-code");
    assert.equal(options.flowId, "selected-flow");
    return { data: { user: { id: "synthetic", identities: [{ provider: "email" }, { provider: "google" }] } } };
  } });
  const destination = await route.request(new URLSearchParams({
    code: "test-code", flow: "google", sb_flow_id: "selected-flow", locale: "es", next: "/browse?q=test#results",
  }));
  assert.equal(destination.href, "https://app.example/es/browse?q=test&linked=1#results");
  assert.deepEqual(route.linkCounts(), [1, 1]);
});

test("legacy code exchange retains its original internal destination without a flow ID", async () => {
  const route = callback({ exchange: async (_code, options) => {
    assert.equal(options, undefined);
    return { data: { user: { identities: [{ provider: "email" }] } } };
  } });
  const destination = await route.request(new URLSearchParams({ code: "legacy-code", next: "/he/reset-password" }));
  assert.equal(destination.href, "https://app.example/he/reset-password");
  assert.deepEqual(route.linkCounts(), [0, 0]);
});
