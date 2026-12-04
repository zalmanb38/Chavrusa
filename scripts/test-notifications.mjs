// Run with node --test scripts/test-notifications.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/notifications.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

const profile = {
  languages: ["en"],
  suspended: false,
  phone: "+12025550123",
  phone_verified: true,
};
const preferences = {
  channel: "both",
  activity_emails: true,
  sms_opted_out_at: null,
};
const lookupError = { data: null, error: { message: "sensitive lookup detail" } };

function fixture({
  profileLookup = { data: profile },
  preferenceLookup = { data: preferences },
  authLookup = { data: { user: { email: "member@example.invalid" } } },
  smsGate = { data: { allowed: true } },
} = {}) {
  const calls = { email: [], sms: [], auth: 0, cap: 0 };
  const contents = [];
  const dependencies = {
    "next-intl/server": { getTranslations: async () => (key, values) => (values?.subjects ? `${key}:${values.subjects}` : key) },
    "next-intl": { hasLocale: (locales, locale) => locales.includes(locale) },
    "@/i18n/routing": { routing: { locales: ["en"], defaultLocale: "en" } },
    "@/lib/email": {
      sendEmail: async (options) => {
        calls.email.push(options);
        return { sent: true };
      },
    },
    "@/lib/sms": {
      countSegments: () => 1,
      smsAvailableFor: () => true,
      sendSms: async (options) => {
        calls.sms.push(options);
        return { sent: true };
      },
    },
    "@/lib/email-template": {
      renderEmailHtml: () => "",
      renderEmailText: (content) => {
        contents.push(content);
        return "";
      },
    },
    "@/lib/site": { SITE_URL: "https://example.invalid" },
    "@/lib/topic-names": { topicName: (key) => `name:${key}` },
    "@/lib/unsubscribe": {
      unsubscribeHeaders: () => ({ "List-Unsubscribe": "<https://example.invalid/unsubscribe>" }),
      unsubscribePageUrl: () => "https://example.invalid/unsubscribe",
      unsubscribeToken: () => "synthetic-token",
    },
  };

  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: (name) => {
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected import: ${name}`);
      return dependencies[name];
    },
  });

  const admin = {
    from(table) {
      const lookup = { profiles: profileLookup, notification_preferences: preferenceLookup };
      assert.ok(Object.hasOwn(lookup, table));
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => lookup[table] }),
        }),
      };
    },
    auth: { admin: { getUserById: async () => {
      calls.auth += 1;
      return authLookup;
    } } },
    async rpc(name) {
      assert.equal(name, "record_sms_send");
      calls.cap += 1;
      return smsGate;
    },
  };

  return {
    calls,
    contents,
    deliver: (extra = {}) => exports.deliver({
      admin,
      recipientId: "synthetic-member",
      kind: "connect_request",
      senderName: "Synthetic Sender",
      path: "/requests",
      ...extra,
    }),
  };
}

for (const [name, options, expected] of [
  ["profile lookup fails", { profileLookup: lookupError }, "recipient_profile_lookup_failed"],
  ["preferences lookup fails", { preferenceLookup: lookupError }, "recipient_preferences_lookup_failed"],
  ["profile is missing", { profileLookup: { data: null } }, "recipient_profile_missing"],
  ["suspension status is unknown", { profileLookup: { data: { ...profile, suspended: null } } }, "recipient_suspension_unknown"],
  ["recipient is suspended", { profileLookup: { data: { ...profile, suspended: true } } }, "recipient_suspended"],
  ["both channels are opted out", { preferenceLookup: { data: { ...preferences, activity_emails: false, sms_opted_out_at: "2026-01-01" } } }, "email_skipped_unsubscribed"],
]) {
  test(name, async () => {
    const { calls, deliver } = fixture(options);
    const result = await deliver();
    assert.equal(result.emailSent, false);
    assert.equal(result.smsSent, false);
    assert.ok(result.notes.includes(expected) || result.skipped === expected);
    assert.deepEqual(calls, { email: [], sms: [], auth: 0, cap: 0 });
  });
}

test("missing preferences retain email delivery and unsubscribe headers", async () => {
  const { calls, deliver } = fixture({ preferenceLookup: { data: null } });
  const result = await deliver();
  assert.equal(result.emailSent, true);
  assert.equal(result.smsSent, false);
  assert.ok(calls.email[0].headers["List-Unsubscribe"]);
});

test("delivers normally on both configured channels", async () => {
  const { calls, deliver } = fixture();
  const result = await deliver();
  assert.equal(result.emailSent, true);
  assert.equal(result.smsSent, true);
  assert.equal(calls.cap, 1);
});

test("auth lookup failure preserves successful SMS delivery", async () => {
  const { calls, deliver } = fixture({ authLookup: lookupError });
  const result = await deliver();
  assert.equal(result.emailSent, false);
  assert.equal(result.smsSent, true);
  assert.equal(result.notes.join(";"), "recipient_auth_lookup_failed");
  assert.equal(calls.email.length, 0);
});

test("email-only lookup failure skips delivery without throwing", async () => {
  const { calls, deliver } = fixture({
    preferenceLookup: { data: null },
    authLookup: lookupError,
  });
  const result = await deliver();
  assert.equal(result.emailSent, false);
  assert.equal(result.smsSent, false);
  assert.equal(result.notes.join(";"), "recipient_auth_lookup_failed");
  assert.equal(calls.email.length, 0);
});

test("SMS-only delivery never requires an auth lookup", async () => {
  const { calls, deliver } = fixture({
    preferenceLookup: { data: { ...preferences, channel: "sms" } },
    authLookup: lookupError,
  });
  const result = await deliver();
  assert.equal(result.smsSent, true);
  assert.equal(result.emailSent, false);
  assert.equal(calls.auth, 0);
});

test("failed SMS cap prevents texting and preserves allowed email fallback", async () => {
  const { calls, deliver } = fixture({
    preferenceLookup: { data: { ...preferences, channel: "sms" } },
    smsGate: lookupError,
  });
  const result = await deliver();
  assert.equal(result.smsSent, false);
  assert.equal(result.emailSent, true);
  assert.equal(calls.sms.length, 0);
  assert.ok(result.notes.includes("sms_cap_unavailable"));
  assert.ok(!result.notes.join(";").includes(lookupError.error.message));
});

test("a request that named subjects says so in the one email it sends", async () => {
  const { calls, contents, deliver } = fixture();
  const result = await deliver({ subjects: ["chumash", "gemara"] });
  assert.equal(result.emailSent, true);
  assert.equal(calls.email.length, 1);
  assert.equal(contents[0].paragraphs[0], "connect_requestBodySubjects:name:chumash, name:gemara");
  // Texts are deliberately unchanged: same body, no subjects.
  assert.ok(!JSON.stringify(calls.sms).includes("name:chumash"));
});

test("a request with no subjects sends the original email body", async () => {
  const { contents, deliver } = fixture();
  await deliver({ subjects: [] });
  assert.equal(contents[0].paragraphs[0], "connect_requestBody");
  const second = fixture();
  await second.deliver();
  assert.equal(second.contents[0].paragraphs[0], "connect_requestBody");
});
