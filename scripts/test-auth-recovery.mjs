// Run with node --test scripts/test-auth-recovery.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { Webhook } from "standardwebhooks";

function load(path, dependencies, globals = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, {
    URL,
    ...globals,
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
    "@/lib/welcome-email": { maybeSendWelcomeEmail: async () => "disabled" },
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

test("the signed email hook preserves signup callback and PKCE redirect parameters", async () => {
  const redirect = new URL(paths.authCallbackUrl(
    "https://app.example", "/browse?topic=daf&city=Boston", "he", "confirmation",
  ));
  redirect.searchParams.set("sb_flow_id", "synthetic-flow");
  const deliveries = await sendHookEmail("signup", redirect.href);
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].link.searchParams.get("type"), "signup");
  assert.equal(deliveries[0].link.searchParams.get("redirect_to"), redirect.href);
});

test("secure email change keeps both verification links and the unclassified callback", async () => {
  const redirect = new URL("/auth/callback", "https://app.example");
  redirect.searchParams.set("next", "/he/profile?emailChanged=1");
  const deliveries = await sendHookEmail("email_change", redirect.href);
  assert.equal(deliveries.length, 2);
  assert.equal(deliveries[0].to, "current@example.invalid");
  assert.equal(deliveries[0].link.searchParams.get("token"), "current-token");
  assert.equal(deliveries[1].to, "new@example.invalid");
  assert.equal(deliveries[1].link.searchParams.get("token"), "new-token");
  for (const { link } of deliveries) {
    assert.equal(link.searchParams.get("type"), "email_change");
    assert.equal(link.searchParams.get("redirect_to"), redirect.href);
  }

  const failedParams = new URLSearchParams(redirect.searchParams);
  failedParams.set("error_code", "otp_expired");
  const failure = await callback().request(failedParams);
  assert.equal(failure.pathname, "/he/login");
  assert.equal(failure.searchParams.get("flow"), null);
  // First of the two confirmations: no code, not a failure.
  const first = new URLSearchParams(redirect.searchParams);
  first.set("message", "Confirmation link accepted. Please proceed to confirm link sent to the other email");
  const pending = await callback().request(first);
  assert.equal(pending.pathname, "/he/email-change");
  assert.equal(pending.searchParams.get("status"), "pending");
  // Nothing in the query: the browser checks the fragment.
  const unknown = await callback().request(redirect.searchParams);
  assert.equal(unknown.searchParams.get("status"), "check");
  const success = await callback({
    exchange: async () => ({ data: { user: { identities: [{ provider: "email" }] } } }),
  }).request(new URLSearchParams({ next: "/he/profile?emailChanged=1", code: "synthetic-code" }));
  assert.equal(success.href, "https://app.example/he/email-change?status=done");
});

async function sendHookEmail(action, redirectTo) {
  const deliveries = [];
  const locales = ["en", "he", "fr", "es"];
  const secret = "whsec_" + Buffer.from("synthetic test hook secret").toString("base64");
  const hook = load("../src/app/api/auth/send-email-hook/route.ts", {
    "next/server": { NextResponse: { json: (body) => body } },
    "standardwebhooks": { Webhook },
    "next-intl/server": { getTranslations: async () => (key) => key },
    "next-intl": { hasLocale: (supported, value) => supported.includes(value) },
    "@/i18n/routing": { routing: { locales, defaultLocale: "en" } },
    "@/lib/email": { sendEmail: async (mail) => {
      deliveries.push({ to: mail.to, link: new URL(mail.text) });
      return { sent: true };
    } },
    "@/lib/email-template": {
      renderEmailText: (content) => content.action.url,
      renderEmailHtml: () => "",
    },
  }, { process: { env: {
    SUPABASE_SEND_EMAIL_HOOK_SECRET: "v1," + secret,
    NEXT_PUBLIC_SUPABASE_URL: "https://supabase.example.invalid",
  } } });

  const body = JSON.stringify({
    user: { email: "current@example.invalid", new_email: "new@example.invalid" },
    email_data: {
      email_action_type: action,
      redirect_to: redirectTo,
      token_hash: "new-token",
      token_hash_new: "current-token",
    },
  });
  const timestamp = new Date();
  const id = "synthetic-hook";
  const result = await hook.POST(new Request("https://app.example/api/auth/send-email-hook", {
    method: "POST",
    body,
    headers: {
      "webhook-id": id,
      "webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
      "webhook-signature": new Webhook(secret).sign(id, timestamp, body),
    },
  }));
  assert.equal(result.sent, deliveries.length);
  return deliveries;
}

test("email change: first confirmation is pending, dead links are failures", () => {
  const q = (s) => new URLSearchParams(s);
  const accepted = "Confirmation link accepted. Please proceed to confirm link sent to the other email";
  assert.equal(paths.classifyEmailChangeReturn(q({ message: accepted })), "pending");
  assert.equal(paths.classifyEmailChangeReturn(q({ message: accepted, error: "x" })), "failed");
  assert.equal(paths.classifyEmailChangeReturn(q({ error_code: "otp_expired" })), "failed");
  assert.equal(paths.classifyEmailChangeReturn(q({ error_description: "Email link is invalid" })), "failed");
  assert.equal(paths.classifyEmailChangeReturn(q({ message: "something else" })), "failed");
  assert.equal(paths.classifyEmailChangeReturn(q({ message: accepted + "x".repeat(400) })), "failed");
  assert.equal(paths.classifyEmailChangeReturn(q({})), "check");
  assert.equal(paths.isEmailChangeNext("/en/profile?emailChanged=1"), true);
  assert.equal(paths.isEmailChangeNext("/en/profile"), false);
  assert.equal(paths.isEmailChangeNext(null), false);
});
