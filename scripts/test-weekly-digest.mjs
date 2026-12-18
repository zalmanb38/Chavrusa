// Run the actual handlers against an in-memory RPC stub and idempotent fake provider.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import crypto from "node:crypto";
import ts from "typescript";

function fixture() {
  const env = { CRON_SECRET: "test", NEW_MEMBER_DIGEST_ENABLED: "true",
    RESEND_API_KEY: "fake", UNSUBSCRIBE_SECRET: "fixture", NEW_MEMBER_DIGEST_UNRESTRICTED: "true" };
  const row = { recipient_id: "synthetic-id", email: "fixture@example.invalid",
    languages: ["en"], shared_topics: ["a"], new_member_count: 1 };
  const edition = { ids: [row.recipient_id], week: "2026-11-29", cutoff: "2026-11-30T15:00:00Z",
    candidates: 1, pending: 1, missedWeeks: null };
  const state = { edition, env, row, requests: [], accepted: new Map(), logs: [],
    prefs: { new_member_emails: true, activity_emails: true } };
  state.now = Date.parse("2026-12-02T09:59:59Z");
  class Clock extends Date {
    constructor(value) { super(value === undefined ? state.now : value); }
    static now() { return state.now; }
  }
  const admin = {
    rpc: async (name, args) => {
      if (name === "weekly_digest_open") return { data: edition, error: state.missing };
      if (name === "weekly_digest_read") return { data: { ...row, recipient_id: args.p_id }, error: state.readError };
      if (name === "weekly_digest_claim") {
        state.onClaim?.(args.p_id);
        if (state.optOut || state.saved === args.p_id) return { data: "skipped" };
        if (state.claimId === args.p_id && state.fingerprint !== args.p_fingerprint) return { data: "uncertain" };
        state.claimId = args.p_id;
        state.fingerprint = args.p_fingerprint;
        return { data: "claimed" };
      }
      assert.equal(name, "weekly_digest_accept");
      if (state.stampError) return { error: true };
      state.saved = args.p_id;
      return { data: true };
    },
    from: (table) => {
      assert.equal(table, "notification_preferences");
      return { upsert: async ({ id, ...change }) => {
        assert.equal(id, row.recipient_id);
        Object.assign(state.prefs, change);
        return {};
      } };
    },
  };
  const deps = {

    crypto, "node:crypto": crypto,
    "next/server": { NextResponse: Response },
    "next-intl/server": { getTranslations: async () => (key, args) => key + JSON.stringify(args ?? {}) },
    "next-intl": { hasLocale: (locales, lang) => locales.includes(lang) },
    "@/lib/supabase/admin": { createAdminClient: () => admin },
    "@/lib/verification": { PHONE_VERIFICATION_REQUIRED: false },
    "@/lib/site": { SUPPORT_EMAIL: "support@example.invalid", SITE_URL: "https://example.invalid" },
    "@/lib/email-template": { renderEmailText: JSON.stringify, renderEmailHtml: JSON.stringify },
    "@/lib/topic-names": { topicName: (key) => key, topicNameHe: (key) => key },
    "@/lib/profile-options": { TOPIC_KEYS: ["a"], OTHER_TOPIC: "other", isTopicKey: (key) => key === "a" },
    "@/i18n/routing": { routing: { locales: ["en","he"], defaultLocale: "en" } },
  };
  const fakeFetch = async (_url, { headers, body }) => {
    const key = headers["Idempotency-Key"];
    assert.match(key, /^[0-9a-f]{64}$/);
    state.requests.push({ key, body: JSON.parse(body) });
    if (state.accepted.has(key)) assert.equal(state.accepted.get(key), body);
    state.accepted.set(key, body);
    if (state.ambiguous) throw Error("synthetic network failure");
    return Response.json({ id: "fake-receipt" });
  };
  function load(path) {
    const source = readFileSync(new URL("../src/" + path + ".ts", import.meta.url), "utf8");
    const js = ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    } }).outputText;
    const exports = {};
    runInNewContext(js, { exports, Date: Clock, Buffer, URL, URLSearchParams, AbortSignal, process: { env }, fetch: fakeFetch,
      console: { info: (...args) => state.logs.push(args) },
      require: (name) => { assert.ok(Object.hasOwn(deps, name), name); return deps[name]; } });
    return exports;
  }
  deps["@/lib/scheduled-mail-calendar"] = load("lib/scheduled-mail-calendar");
  deps["@/lib/weekly-digest-template"] = load("lib/weekly-digest-template");
  state.template = (row, locale) => deps["@/lib/weekly-digest-template"].weeklyDigestTemplateData(row, locale, edition.week);
  state.path = deps["@/lib/weekly-digest-template"].editionBrowsePath;
  deps["@/lib/email"] = load("lib/email");
  deps["@/lib/digest-recipients"] = load("lib/digest-recipients");
  deps["@/lib/unsubscribe"] = load("lib/unsubscribe");
  deps["@/lib/weekly-digest-email-template"] = load("lib/weekly-digest-email-template");
  deps["@/lib/weekly-digest-email"] = load("lib/weekly-digest-email");
  const { GET } = load("app/api/cron/new-member-digest/route");
  const { POST } = load("app/api/unsubscribe/route");
  state.run = async () => (await GET(new Request("https://example.invalid", {
    headers: { authorization: "Bearer test" },
  }))).json();
  state.unsubscribe = POST;
  return state;
}

test("disabled, empty, missing migration, lookup/signing failure and dispatch opt-out send nothing", async () => {
  for (const change of [
    f => { f.env.NEW_MEMBER_DIGEST_ENABLED = "false"; },
    f => { f.edition.ids = []; f.edition.candidates = 0; },
    f => { f.now = Date.parse("2026-12-04T15:00Z"); }, f => { f.now = NaN; },
    f => { f.missing = true; }, f => { f.readError = true; },
    f => { delete f.env.UNSUBSCRIBE_SECRET; }, f => { f.optOut = true; },
  ]) {
    const f = fixture();
    change(f);
    await f.run();
    assert.equal(f.requests.length, 0);
  }
});

test("identical uncertain and acknowledged-but-unstamped retries use the same provider key", async () => {
  for (const fault of ["ambiguous","stampError"]) {
    const f = fixture();
    f[fault] = true;
    const first = await f.run();
    assert.equal(first.uncertain, 1);
    assert.equal(first.accepted, fault === "stampError" ? 1 : 0);
    f[fault] = false;
    assert.equal((await f.run()).accepted, 1);
    assert.equal(f.requests.length, 2);
    assert.equal(f.accepted.size, 1);
    assert.equal((await f.run()).skipped, 1);
  }
});

test("changed address, locale and rendered content suppress replay", async () => {
  for (const change of [f => { f.row.email = "changed@example.invalid"; },
    f => { f.row.languages = ["he"]; }, f => { f.row.new_member_count++; }]) {
    const f = fixture();
    f.ambiguous = true;
    await f.run();
    change(f);
    assert.equal((await f.run()).uncertain, 1);
    assert.equal(f.requests.length, 1);
  }
});

test("member's signed one-click POST stops the community list and diagnostics contain only aggregates", async () => {
  const f = fixture();
  const totals = await f.run();
  assert.ok(totals.lateMinutes > 0);
  const headers = f.requests[0].body.headers;
  const response = await f.unsubscribe(new Request(headers["List-Unsubscribe"].slice(1,-1), {
    method: "POST", body: headers["List-Unsubscribe-Post"],
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(f.prefs, { new_member_emails: false, activity_emails: true });
  assert.doesNotMatch(JSON.stringify([totals, f.logs]), /synthetic-id|example.invalid|fixture|One-Click/);
});

test("template links expose only the locale and validated subject keys", () => {
  const f = fixture();
  const data = f.template({ ...f.row, profile_name: "   " }, "en");
  assert.equal(data.profileName, null);
  assert.equal(data.primaryBrowsePath, "/en/browse?edition=2026-11-29");
  assert.equal(data.subjects[0].browsePath, data.primaryBrowsePath + "&editionTopic=a");
  for (const unsafe of ["//outside.invalid", "2026-11-31", ["2026-11-29"], "2026-11-28"]) {
    assert.equal(f.path("en", unsafe), null);
  }
  assert.equal(f.path("en","2026-11-29","../outside"), null);
  assert.equal(f.template({ ...f.row, shared_topics: ["../private"] }, "en"), null);
  assert.equal(f.template(f.row, "../"), null);
});

test("world date changes between recipients: a fresh post-claim check vetoes only the later send", async () => {
  const f = fixture();
  f.edition.ids.push("second");
  f.edition.pending = f.edition.candidates = 2;
  f.onClaim = id => { if (id === "second") f.now += 1000; };
  const outcome = await f.run();
  assert.equal(outcome.accepted, 1);
  assert.equal(outcome.deferred, "restricted");
  assert.equal(f.requests.length, 1);
  assert.equal(f.saved, f.row.recipient_id);
});

test("a retry crossing into a restricted instant keeps the previous uncertainty", async () => {
  const f = fixture();
  f.ambiguous = true;
  assert.equal((await f.run()).uncertain, 1);
  const fingerprint = f.fingerprint;
  f.ambiguous = false;
  f.onClaim = () => { f.now += 1000; };
  assert.equal((await f.run()).deferred, "restricted");
  assert.equal(f.requests.length, 1);
  assert.equal(f.saved, undefined);
  assert.equal(f.fingerprint, fingerprint);
});

test("a claim straddling the next Sunday cutoff cannot send the expired edition", async () => {
  const f = fixture();
  f.now = Date.parse("2026-12-06T14:59:59Z");
  f.onClaim = () => { f.now += 1000; };
  assert.equal((await f.run()).deferred, "outside_edition");
  assert.equal(f.requests.length, 0);
});

test("fail closed: with neither an allow-list nor the unrestricted switch nothing is opened or sent", async () => {
  for (const change of [
    f => { delete f.env.NEW_MEMBER_DIGEST_UNRESTRICTED; },
    f => { f.env.NEW_MEMBER_DIGEST_UNRESTRICTED = "yes"; },
    f => { f.env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST = ""; delete f.env.NEW_MEMBER_DIGEST_UNRESTRICTED; },
    f => { f.env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST = "not-an-address, ;"; },       // malformed list is closed, not open
    f => { f.env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST = "  "; delete f.env.NEW_MEMBER_DIGEST_UNRESTRICTED; },
  ]) {
    const f = fixture();
    change(f);
    const out = await f.run();
    assert.equal(f.requests.length, 0);
    assert.equal(out.skipped, "no_recipient_allowlist");
  }
});

test("allow-list: only listed addresses are sent (case-insensitive), others are untouched and unclaimed", async () => {
  const other = fixture();
  other.env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST = "owner@example.invalid";
  const out = await other.run();
  assert.equal(other.requests.length, 0);
  assert.equal(out.notAllowlisted, 1);
  assert.equal(other.claimId, undefined, "an unlisted member's claim is never taken");

  const listed = fixture();
  listed.env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST = "Owner@Example.invalid; FIXTURE@example.invalid";
  const sent = await listed.run();
  assert.equal(sent.accepted, 1);
  assert.equal(listed.requests.length, 1);
  // The allow-list also wins over the unrestricted switch.
  const both = fixture();
  both.env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST = "owner@example.invalid";
  both.env.NEW_MEMBER_DIGEST_UNRESTRICTED = "true";
  await both.run();
  assert.equal(both.requests.length, 0);
});

test("allow-list run is not repeatable: a second run in the same window sends nothing more", async () => {
  const f = fixture();
  f.env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST = "fixture@example.invalid";
  assert.equal((await f.run()).accepted, 1);
  const again = await f.run();
  assert.equal(again.accepted, 0);
  assert.equal(f.requests.length, 1);
});

test("diagnostics never contain an email address", async () => {
  const f = fixture();
  f.env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST = "owner@example.invalid";
  const out = await f.run();
  assert.doesNotMatch(JSON.stringify([out, f.logs]), /@/);
});

test("owner test may ignore the calendar only in allow-list mode, never otherwise", async () => {
  const restricted = () => { const f = fixture(); f.now = Date.parse("2026-12-05T15:00:00Z"); return f; };
  // Restricted day, allow-list + override: sent.
  const a = restricted();
  a.env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST = "fixture@example.invalid";
  a.env.NEW_MEMBER_DIGEST_TEST_IGNORE_CALENDAR = "true";
  assert.equal((await a.run()).accepted, 1);
  // Restricted day, allow-list without override: deferred.
  const b = restricted();
  b.env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST = "fixture@example.invalid";
  assert.equal((await b.run()).deferred !== undefined, true);
  assert.equal(b.requests.length, 0);
  // Override with unrestricted mode: ignored, still deferred.
  const c = restricted();
  c.env.NEW_MEMBER_DIGEST_TEST_IGNORE_CALENDAR = "true";
  await c.run();
  assert.equal(c.requests.length, 0);
  // Override alone (closed): nothing.
  const d = restricted();
  delete d.env.NEW_MEMBER_DIGEST_UNRESTRICTED;
  d.env.NEW_MEMBER_DIGEST_TEST_IGNORE_CALENDAR = "true";
  await d.run();
  assert.equal(d.requests.length, 0);
});
