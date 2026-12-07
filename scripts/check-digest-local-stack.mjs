// Signed-in checks for the weekly digest, against a disposable local Supabase
// stack and a running copy of the app. Synthetic accounts only; every network
// destination must be loopback.
//
//   supabase status -o json | node scripts/check-digest-local-stack.mjs
//
// Reads ONLY the stack's status JSON on stdin. Optional environment:
//   DIGEST_API_URL  the API address the status must report   (default http://127.0.0.1:55321)
//   DIGEST_APP_URL  where the app is listening               (default http://127.0.0.1:35419)
// The defaults are the Windows fixture's; the GitHub Actions job sets both.
//
// Each of the five checks runs on its own and reports its own result, so one
// failure does not hide the others. A failure says what was requested and what
// came back. Keys, tokens and cookie values are never printed.
import { createServerClient } from "@supabase/ssr";
import { randomUUID } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import {
  annotation, describePage, isLoopbackUrl, listNames, makeRedactor, summarize,
} from "./digest-check-support.mjs";

const config = JSON.parse(readFileSync(0, "utf8").replace(/^﻿/, ""));
const url = config.API_URL;
const service = config.SERVICE_ROLE_KEY;
const anon = config.ANON_KEY;
const app = process.env.DIGEST_APP_URL ?? "http://127.0.0.1:35419";
const expectedApi = process.env.DIGEST_API_URL ?? "http://127.0.0.1:55321";
const redact = makeRedactor([service, anon]);

// Isolation first: refuse to do anything unless both ends are on this machine.
const problems = [];
if (url !== expectedApi) problems.push(`the stack reports API_URL ${redact(url)}, expected ${expectedApi}`);
if (!isLoopbackUrl(url)) problems.push("the API address is not loopback");
if (!isLoopbackUrl(app)) problems.push(`the app address ${redact(app)} is not loopback`);
if (!anon || !service) problems.push("the status JSON has no ANON_KEY or SERVICE_ROLE_KEY");
if (problems.length) {
  console.error("Refusing to run: " + problems.join("; "));
  process.exit(2);
}

const TIMEOUT_MS = 20000;
const dayMs = 86400000;

async function http(target, init) {
  const started = Date.now();
  try {
    const res = await fetch(target, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { res, ms: Date.now() - started };
  } catch (error) {
    const where = new URL(target);
    // Node reports a refused connection as "fetch failed"; the reason is nested.
    const cause = error.cause;
    const why = error.name === "TimeoutError" ? `no answer within ${TIMEOUT_MS / 1000}s`
      : (cause?.code ?? cause?.errors?.[0]?.code ?? cause?.message ?? error.message);
    throw new Error(`${init.method ?? "GET"} ${where.pathname}${where.search} failed: ${why}`);
  }
}

// A request to the local API. Anything but a 2xx answer is an error that
// carries the status and the (short) body the API gave.
async function api(path, method, body, { token = service, key = service, prefer } = {}) {
  const { res } = await http(url + path, {
    method, redirect: "error",
    headers: { apikey: key, Authorization: "Bearer " + token, "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`${method} ${path.split("?")[0]} answered HTTP ${res.status}: ${JSON.stringify(data)?.slice(0, 200)}`);
  }
  return data;
}
const rpc = (name, args) => api("/rest/v1/rpc/" + name, "POST", args);

async function page(path, cookie) {
  const { res, ms } = await http(app + path, { headers: { cookie }, redirect: "manual" });
  return { path, ms, status: res.status, location: res.headers.get("location"), html: await res.text() };
}
function expectPage(p, want = 200) {
  if (p.status !== want) throw new Error(`GET ${p.path}: expected HTTP ${want}, got ${describePage(p)}`);
}
function expect(condition, message) {
  if (!condition) throw new Error(message);
}

// ── setup: synthetic members, a real session, an accepted edition ──────────
let setupFailure = null;
let step = "starting";
const ctx = {};
try {
  const password = randomUUID() + "Aa9!";
  const shifted = new Date(Date.now() - 15 * 3600000);
  const cutoff = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() - shifted.getUTCDay(), 15);

  async function member(age, daysAgo, name) {
    const email = randomUUID() + "@example.invalid";
    const account = await api("/auth/v1/admin/users", "POST",
      { email, password, email_confirm: true, user_metadata: { age_confirmed: age } });
    const rows = await api("/rest/v1/profiles?id=eq." + account.id, "PATCH", {
      name, is_active: true, is_looking: true, languages: ["en"], preference: "both",
      topics: ["chumash"], created_at: new Date(cutoff - daysAgo * dayMs).toISOString(),
    }, { prefer: "return=representation" });
    // PATCH matching nothing still answers 2xx, so say so out loud.
    expect(Array.isArray(rows) && rows.length === 1,
      `signing "${name}" up did not create a profile row (the update matched ${rows?.length ?? 0})`);
    return { id: account.id, email };
  }

  step = "create the synthetic members";
  ctx.reader = await member(true, 30, "Synthetic Reader");
  ctx.learner = await member(true, 1, "Synthetic Included");
  await member(true, 2, "Synthetic Earlier");
  await member(false, 1, "Synthetic Excluded");

  step = "sign the reader in";
  const session = await api("/auth/v1/token?grant_type=password", "POST",
    { email: ctx.reader.email, password }, { token: anon, key: anon });

  step = "open the edition, read the reader's row, claim and accept it";
  const edition = await rpc("weekly_digest_open", { p_phone: false, p_topics: ["chumash"] });
  expect(edition?.week, `weekly_digest_open returned no edition week: ${JSON.stringify(edition)?.slice(0, 120)}`);
  const args = { p_week: edition.week, p_id: ctx.reader.id, p_phone: false };
  const row = await rpc("weekly_digest_read", args);
  expect(row?.new_member_count === 2, `the reader's digest row counts ${row?.new_member_count} newcomers, expected 2`);
  const claimed = await rpc("weekly_digest_claim", { ...args, p_content: row, p_fingerprint: "fixture" });
  expect(claimed === "claimed", `weekly_digest_claim answered ${JSON.stringify(claimed)}, expected "claimed"`);
  const accepted = await rpc("weekly_digest_accept", { p_week: edition.week, p_id: ctx.reader.id, p_fingerprint: "fixture" });
  expect(accepted === true, `weekly_digest_accept answered ${JSON.stringify(accepted)}, expected true`);

  step = "turn the session into the cookies the app expects";
  const jar = new Map();
  const browser = createServerClient(url, anon, { cookies: {
    getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
    setAll: (values) => values.forEach(({ name, value }) => jar.set(name, value)),
  } });
  const { error } = await browser.auth.setSession(session);
  expect(!error, `could not establish the synthetic session: ${error?.message}`);
  expect(jar.size > 0, "the session produced no cookies");
  ctx.cookie = Array.from(jar, ([k, v]) => k + "=" + v).join("; ");
  ctx.week = edition.week;
  ctx.edition = "/en/browse?edition=" + edition.week + "&editionTopic=chumash";
} catch (error) {
  setupFailure = `while trying to ${step}: ${redact(error.message)}`;
}

// ── the five checks ────────────────────────────────────────────────────────
const CHECKS = [
  ["Signed-in edition ordering", async () => {
    const p = await page(ctx.edition, ctx.cookie);
    expectPage(p);
    const seen = `The page lists: ${listNames(p.html)}.`;
    expect(p.html.includes("Synthetic Included"), `the newcomer who should be listed is missing. ${seen}`);
    expect(!p.html.includes("Synthetic Excluded"), `a member without 18+ confirmation is listed. ${seen}`);
    expect(p.html.includes("Synthetic Earlier"), `the earlier newcomer is missing. ${seen}`);
    expect(p.html.indexOf("Synthetic Included") < p.html.indexOf("Synthetic Earlier"),
      `expected the newest first (Included before Earlier). ${seen}`);
  }],
  ["Ordinary Browse", async () => expectPage(await page("/en/browse", ctx.cookie))],
  ["Suggested", async () => expectPage(await page("/en/browse?view=suggested", ctx.cookie))],
  ["Blocking, both directions", async () => {
    for (const [label, blocker, blocked] of [["reader blocks learner", ctx.reader, ctx.learner],
                                             ["learner blocks reader", ctx.learner, ctx.reader]]) {
      await api("/rest/v1/blocks", "POST", { blocker_id: blocker.id, blocked_id: blocked.id });
      let failure;
      try {
        const p = await page(ctx.edition, ctx.cookie);
        expectPage(p);
        const seen = `The page lists: ${listNames(p.html)}.`;
        expect(!p.html.includes("Synthetic Included"), `${label}: the blocked newcomer is still listed. ${seen}`);
        expect(p.html.includes("Synthetic Earlier"), `${label}: the unrelated newcomer disappeared. ${seen}`);
      } catch (error) {
        failure = error;
      }
      // Always lifted, so a failure here cannot leak into the next check.
      // If lifting fails too, the failure that came first is the one reported.
      try {
        await api("/rest/v1/blocks?blocker_id=eq." + blocker.id + "&blocked_id=eq." + blocked.id, "DELETE");
      } catch (error) {
        failure ??= error;
      }
      if (failure) throw failure;
    }
  }],
  ["Community email opt-out", async () => {
    await api("/rest/v1/notification_preferences?id=eq." + ctx.reader.id, "PATCH", { new_member_emails: false });
    // The update matches nothing, and still says 2xx, if the row is missing.
    const stored = await api("/rest/v1/notification_preferences?select=new_member_emails&id=eq." + ctx.reader.id, "GET");
    expect(stored?.[0]?.new_member_emails === false,
      `the opt-out was not stored (the preferences row reads ${JSON.stringify(stored)})`);
    const p = await page(ctx.edition, ctx.cookie);
    expectPage(p);
    expect(!/Synthetic (Included|Earlier)/.test(p.html),
      `opted out, the edition page still lists newcomers. The page lists: ${listNames(p.html)}.`);
  }],
];

const results = [];
if (!setupFailure) {
  for (const [name, run] of CHECKS) {
    const started = Date.now();
    try {
      await run();
      results.push({ name, ok: true, ms: Date.now() - started });
    } catch (error) {
      results.push({ name, ok: false, detail: redact(error.message) });
    }
  }
}

// ── report ─────────────────────────────────────────────────────────────────
const report = summarize(CHECKS.map(([name]) => name), setupFailure, results);
if (ctx.week) console.log(`Edition ${ctx.week}; app ${app}; API ${url}`);
report.lines.forEach((line) => console.log(line));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report.markdown + "\n");
if (process.env.GITHUB_ACTIONS === "true") {
  if (setupFailure) console.log(annotation("Setup", setupFailure));
  for (const r of results.filter((x) => !x.ok)) console.log(annotation(r.name, r.detail));
}
if (!report.ok) process.exit(1);
console.log("Signed-in edition order, ordinary Browse, Suggested, both block directions and community opt-out passed.");
