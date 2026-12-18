// End-to-end checks of a member deleting their own account (POST /api/account/delete), against a
// disposable LOCAL Supabase stack and a running copy of the app started with
// ACCOUNT_SELF_DELETE_ENABLED=true. Synthetic accounts only; every network destination must be loopback.
//
//   supabase status -o json | node scripts/check-account-delete-local-stack.mjs
//
// Optional environment: DELETE_API_URL (default http://127.0.0.1:54321), DELETE_APP_URL (default http://127.0.0.1:35419).
// Each scenario reports its own result. Keys, tokens and cookie values are never printed.
import { createServerClient } from "@supabase/ssr";
import { randomUUID } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { isLoopbackUrl, makeRedactor } from "./digest-check-support.mjs";
import { reconcile, importLedger } from "./reconcile-deleted-accounts.mjs";

const config = JSON.parse(readFileSync(0, "utf8").replace(/^﻿/, ""));
const url = config.API_URL;
const service = config.SERVICE_ROLE_KEY;
const anon = config.ANON_KEY;
const app = process.env.DELETE_APP_URL ?? "http://127.0.0.1:35419";
const expectedApi = process.env.DELETE_API_URL ?? "http://127.0.0.1:54321";
const redact = makeRedactor([service, anon]);

const problems = [];
if (url !== expectedApi) problems.push(`the stack reports API_URL ${redact(url)}, expected ${expectedApi}`);
if (!isLoopbackUrl(url)) problems.push("the API address is not loopback");
if (!isLoopbackUrl(app)) problems.push(`the app address ${redact(app)} is not loopback`);
if (!anon || !service) problems.push("the status JSON has no ANON_KEY or SERVICE_ROLE_KEY");
if (problems.length) {
  console.error("Refusing to run: " + problems.join("; "));
  process.exit(2);
}

async function api(path, method, body, { token = service, key = service, prefer } = {}) {
  const res = await fetch(url + path, {
    method, redirect: "error", signal: AbortSignal.timeout(20000),
    headers: { apikey: key, Authorization: "Bearer " + token, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path.split("?")[0]} answered HTTP ${res.status}: ${JSON.stringify(data)?.slice(0, 200)}`);
  return data;
}
const select = (table, query) => api(`/rest/v1/${table}?${query}`, "GET");
const insert = (table, row) => api(`/rest/v1/${table}`, "POST", row, { prefer: "return=representation" });
function expect(condition, message) { if (!condition) throw new Error(message); }

const password = randomUUID() + "Aa9!";
const made = [];
async function member(name, extra = {}) {
  const email = randomUUID() + "@example.invalid";
  const account = await api("/auth/v1/admin/users", "POST", { email, password, email_confirm: true, user_metadata: { age_confirmed: true } });
  const rows = await api("/rest/v1/profiles?id=eq." + account.id, "PATCH",
    { name, is_active: true, is_looking: true, languages: ["en"], preference: "both", topics: ["chumash"], ...extra },
    { prefer: "return=representation" });
  expect(Array.isArray(rows) && rows.length === 1, `creating "${name}" made no profile row`);
  const m = { id: account.id, email, name };
  made.push(m);
  return m;
}

// A signed-in cookie for the app, built the way the app itself reads it.
async function cookieFor(m) {
  const session = await api("/auth/v1/token?grant_type=password", "POST", { email: m.email, password }, { token: anon, key: anon });
  const jar = new Map();
  const browser = createServerClient(url, anon, { cookies: {
    getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
    setAll: (values) => values.forEach(({ name, value }) => jar.set(name, value)),
  } });
  const { error } = await browser.auth.setSession(session);
  expect(!error && jar.size > 0, `could not sign "${m.name}" in`);
  return Array.from(jar, ([k, v]) => k + "=" + v).join("; ");
}
async function deleteAccount(cookie, confirmEmail) {
  const res = await fetch(app + "/api/account/delete", {
    method: "POST", signal: AbortSignal.timeout(30000),
    headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify({ confirmEmail }),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const exists = async (id) => (await select("profiles", `id=eq.${id}&select=id`)).length === 1;
const loginExists = async (id) => {
  const res = await fetch(`${url}/auth/v1/admin/users/${id}`, { headers: { apikey: service, Authorization: "Bearer " + service } });
  return res.status === 200;
};
const past = new Date(Date.now() - 3 * 86400000).toISOString();
async function pair(a, b) {
  const [req] = await insert("connect_requests", { requester_id: a.id, recipient_id: b.id, status: "accepted" });
  return req.id;
}

const results = [];
async function scenario(title, fn) {
  try { await fn(); results.push({ title, ok: true }); console.log("PASS " + title); }
  catch (error) { results.push({ title, ok: false, why: redact(error.message) }); console.log("FAIL " + title + "\n     " + redact(error.message)); }
}

await scenario("signed-out and wrong-email requests delete nothing", async () => {
  const m = await member("Synthetic Keeper");
  const signedOut = await deleteAccount(null, m.email);
  expect(signedOut.status === 401, `signed out: expected 401, got ${signedOut.status}`);
  const cookie = await cookieFor(m);
  const wrong = await deleteAccount(cookie, "someone-else@example.invalid");
  expect(wrong.status === 400 && wrong.body?.error === "confirmation_mismatch", `wrong email: expected 400, got ${wrong.status} ${JSON.stringify(wrong.body)}`);
  expect(await exists(m.id) && await loginExists(m.id), "the account disappeared after a refused request");
});

await scenario("admin and suspended members are refused", async () => {
  const admin = await member("Synthetic Admin", { is_admin: true });
  const suspended = await member("Synthetic Suspended", { suspended: true });
  const a = await deleteAccount(await cookieFor(admin), admin.email);
  const s = await deleteAccount(await cookieFor(suspended), suspended.email);
  expect(a.status === 403 && s.status === 403, `expected 403 and 403, got ${a.status} and ${s.status}`);
  expect(await exists(admin.id) && await exists(suspended.id), "a refused account was deleted");
});

await scenario("a member with an open report against them is not deleted (409) and keeps everything", async () => {
  const reported = await member("Synthetic Reported");
  const reporter = await member("Synthetic Reporter");
  const thread = await pair(reporter, reported);
  await insert("messages", { connect_request_id: thread, sender_id: reported.id, body: "kept while the report is open" });
  await insert("reports", { reporter_id: reporter.id, reported_id: reported.id, reason: "synthetic", connect_request_id: thread });
  const result = await deleteAccount(await cookieFor(reported), reported.email);
  expect(result.status === 409 && result.body?.error === "needs_review", `expected 409 needs_review, got ${result.status} ${JSON.stringify(result.body)}`);
  expect(await exists(reported.id) && await loginExists(reported.id), "the reported member was deleted");
  expect((await select("messages", `connect_request_id=eq.${thread}&select=id`)).length === 1, "the reported conversation lost a message");
});

await scenario("a member who leaves: login and profile gone, partner keeps an anonymous date, nothing else", async () => {
  const leaver = await member("Synthetic Leaver");
  const stayer = await member("Synthetic Stayer");
  const thread = await pair(leaver, stayer);
  await insert("study_sessions", { connect_request_id: thread, proposed_by: leaver.id, scheduled_at: past, status: "confirmed", note: "PRIVATE NOTE" });
  await insert("messages", { connect_request_id: thread, sender_id: leaver.id, body: "private message" });
  const result = await deleteAccount(await cookieFor(leaver), leaver.email);
  expect(result.status === 200 && result.body?.ok === true, `expected 200 ok, got ${result.status} ${JSON.stringify(result.body)}`);
  expect(!(await exists(leaver.id)), "the profile is still there");
  expect(!(await loginExists(leaver.id)), "the login is still there");
  expect((await select("study_sessions", `connect_request_id=eq.${thread}&select=id`)).length === 0, "the shared sessions were not removed");
  const history = await select("session_history", `member_id=eq.${stayer.id}&select=*`);
  expect(history.length === 1 && history[0].kind === "session", `partner history rows: ${history.length}`);
  const text = JSON.stringify(history);
  expect(!text.includes(leaver.id) && !text.includes("PRIVATE") && !text.includes("Leaver"), "the kept history names the member who left or leaks a note");
  expect(await exists(stayer.id), "the remaining member was affected");
});

await scenario("a reporter who leaves: the report survives with a name label and the conversation is kept as evidence", async () => {
  const reporter = await member("Synthetic Leaving Reporter");
  const other = await member("Synthetic Other");
  const thread = await pair(reporter, other);
  await insert("messages", { connect_request_id: thread, sender_id: other.id, body: "evidence line one" });
  await insert("messages", { connect_request_id: thread, sender_id: reporter.id, body: "evidence line two" });
  const [report] = await insert("reports", { reporter_id: reporter.id, reported_id: other.id, reason: "synthetic evidence", connect_request_id: thread });
  const result = await deleteAccount(await cookieFor(reporter), reporter.email);
  expect(result.status === 200, `expected 200, got ${result.status} ${JSON.stringify(result.body)}`);
  const [kept] = await select("reports", `id=eq.${report.id}&select=reporter_id,reporter_label,reported_id`);
  expect(kept && kept.reporter_id === null && kept.reporter_label === "Synthetic Leaving Reporter" && kept.reported_id === other.id, `report after deletion: ${JSON.stringify(kept)}`);
  const evidence = await select("report_evidence", `report_id=eq.${report.id}&select=sender_role,body,message_id`);
  expect(evidence.length === 2, `expected 2 evidence rows, got ${evidence.length}`);
  expect(!JSON.stringify(evidence).includes(reporter.id), "the evidence names the member who left");
  expect(evidence.some((e) => e.sender_role === "reporter") && evidence.some((e) => e.sender_role === "reported"), "evidence roles are wrong");
});

await scenario("a contact message from a member who leaves loses their name and email once handled", async () => {
  const m = await member("Synthetic Writer");
  const [msg] = await insert("contact_messages", { name: "Synthetic Writer", email: m.email, topic: "general", message: "synthetic", user_id: m.id, handled: true });
  const result = await deleteAccount(await cookieFor(m), m.email);
  expect(result.status === 200, `expected 200, got ${result.status}`);
  const [row] = await select("contact_messages", `id=eq.${msg.id}&select=name,email,user_id,former_member`);
  expect(row && row.name === "" && row.email === "" && row.user_id === null && row.former_member === true, `contact message after deletion: ${JSON.stringify(row)}`);
});

await scenario("two members deleted at once leave no history and block nothing", async () => {
  const a = await member("Synthetic Pair A");
  const b = await member("Synthetic Pair B");
  const thread = await pair(a, b);
  await insert("study_sessions", { connect_request_id: thread, proposed_by: a.id, scheduled_at: past, status: "confirmed", note: "" });
  const [ra, rb] = await Promise.all([deleteAccount(await cookieFor(a), a.email), deleteAccount(await cookieFor(b), b.email)]);
  expect(ra.status === 200 && rb.status === 200, `expected 200 and 200, got ${ra.status} and ${rb.status}`);
  expect(!(await exists(a.id)) && !(await exists(b.id)), "a profile is still there");
  const left = await select("session_history", `member_id=in.(${a.id},${b.id})&select=id`);
  expect(left.length === 0, `${left.length} history rows remain for deleted members`);
});

await scenario("a member's photo file is removed from storage with the account (synthetic storage)", async () => {
  const m = await member("Synthetic Photo Owner");
  const path = `${m.id}/synthetic.jpg`;
  const up = await fetch(`${url}/storage/v1/object/profile-photos/${path}`, {
    method: "POST",
    headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "image/jpeg", "x-upsert": "true" },
    body: Buffer.from("ffd8ffe000104a46494600010100000100010000ffd9", "hex"),
  });
  expect(up.ok, `could not put the synthetic photo in storage: HTTP ${up.status}`);
  await insert("profile_photos", { id: m.id, storage_path: path, status: "approved" });
  const present = async () => {
    const res = await fetch(`${url}/storage/v1/object/info/profile-photos/${path}`, { headers: { apikey: service, Authorization: "Bearer " + service } });
    return res.status === 200;
  };
  expect(await present(), "the synthetic photo is not in storage before the test");
  const result = await deleteAccount(await cookieFor(m), m.email);
  expect(result.status === 200 && result.body?.photoCleanup === "done", `expected 200 with photoCleanup done, got ${result.status} ${JSON.stringify(result.body)}`);
  expect(!(await present()), "the photo file is still in storage after the account was deleted");
  const queued = await select("photo_cleanup_queue", `storage_path=eq.${encodeURIComponent(path)}&select=storage_path`);
  expect(queued.length === 0, "the photo is still waiting in the cleanup queue");
});

// ── The deleted-account ledger and the restore reconciliation (synthetic accounts, local Storage) ──
const ledgerUrl = (id) => `${url}/storage/v1/object/deleted-account-ledger/${id}.json`;
const ledgerHeaders = { apikey: service, Authorization: "Bearer " + service };
const ledgerRead = async (id) => { const r = await fetch(ledgerUrl(id), { headers: ledgerHeaders }); return r.ok ? await r.json() : null; };
async function ledgerWrite(id, startedAt, completedAt) {
  const r = await fetch(ledgerUrl(id), { method: "POST", headers: { ...ledgerHeaders, "Content-Type": "application/json", "x-upsert": "true" }, body: JSON.stringify({ v: 1, id, started_at: startedAt, completed_at: completedAt }) });
  expect(r.ok, `could not write the synthetic ledger entry: HTTP ${r.status}`);
}
const stack = { url, key: service, log: () => {} };
const byId = (res) => Object.fromEntries(res.entries.map((e) => [e.id, e.status]));

await scenario("a member's own deletion writes a ledger entry with only an id and timestamps", async () => {
  const m = await member("Synthetic Ledger Subject");
  const result = await deleteAccount(await cookieFor(m), m.email);
  expect(result.status === 200, `expected 200, got ${result.status}`);
  const entry = await ledgerRead(m.id);
  expect(entry, "no ledger entry was written");
  expect(JSON.stringify(Object.keys(entry).sort()) === JSON.stringify(["completed_at", "id", "started_at", "v"]), `unexpected fields: ${Object.keys(entry)}`);
  expect(entry.id === m.id && entry.completed_at && Date.parse(entry.completed_at) >= Date.parse(entry.started_at), "the entry is incomplete");
  const text = JSON.stringify(entry);
  expect(!text.includes(m.email) && !text.includes("Ledger Subject"), "the ledger entry holds a name or email");
});

await scenario("the ledger is closed to members and the public", async () => {
  const m = await member("Synthetic Curious Member");
  const other = await member("Synthetic Ledger Target");
  await ledgerWrite(other.id, new Date(Date.now() + 1000).toISOString(), null);
  const session = await api("/auth/v1/token?grant_type=password", "POST", { email: m.email, password }, { token: anon, key: anon });
  for (const [who, token] of [["signed-in member", session.access_token], ["public key", anon]]) {
    const list = await fetch(`${url}/storage/v1/object/list/deleted-account-ledger`, { method: "POST", headers: { apikey: anon, Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ prefix: "", limit: 100 }) });
    const listed = list.ok ? await list.json() : [];
    expect(!list.ok || listed.length === 0, `the ${who} could list ${listed.length} ledger entries`);
    const read = await fetch(ledgerUrl(other.id), { headers: { apikey: anon, Authorization: "Bearer " + token } });
    expect(!read.ok, `the ${who} could read a ledger entry`);
    const write = await fetch(ledgerUrl(m.id), { method: "POST", headers: { apikey: anon, Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: "{}" });
    expect(!write.ok, `the ${who} could write a ledger entry`);
  }
});

await scenario("restore rehearsal: a restored deleted account is removed again; a newer account is never touched", async () => {
  // A restore brings back an account created before its deletion began: the ledger says deleted, the login exists.
  const revived = await member("Synthetic Restored Member");
  await ledgerWrite(revived.id, new Date(Date.now() + 1000).toISOString(), new Date(Date.now() + 2000).toISOString());
  // A legitimate account created AFTER an entry's start time (an id collision or a bad entry) must be left alone.
  const fresh = await member("Synthetic Newly Registered");
  await ledgerWrite(fresh.id, new Date(Date.now() - 3600000).toISOString(), new Date(Date.now() - 3500000).toISOString());
  const dry = await reconcile({ ...stack });
  expect(byId(dry)[revived.id] === "revived" && byId(dry)[fresh.id] === "newer_account_kept", `dry run classified: ${JSON.stringify([byId(dry)[revived.id], byId(dry)[fresh.id]])}`);
  expect(await exists(revived.id) && await loginExists(revived.id), "the dry run removed an account");
  const applied = await reconcile({ ...stack, apply: true });
  expect(!applied.refused && applied.removed.includes(revived.id) && !applied.removed.includes(fresh.id), `removed: ${JSON.stringify(applied.removed)}`);
  expect(!(await exists(revived.id)) && !(await loginExists(revived.id)), "the restored account is still there");
  expect(await exists(fresh.id) && await loginExists(fresh.id), "a legitimate newer account was removed");
  const again = await reconcile({ ...stack });
  expect(byId(again)[revived.id] === "absent", "a second run still finds the account");
});

await scenario("an interrupted deletion is reported, and only finished when the operator asks", async () => {
  const m = await member("Synthetic Interrupted Member");
  await ledgerWrite(m.id, new Date(Date.now() + 1000).toISOString(), null);
  const first = await reconcile({ ...stack, apply: true });
  expect(byId(first)[m.id] === "interrupted" && await loginExists(m.id), "an interrupted deletion was finished without the flag");
  const second = await reconcile({ ...stack, apply: true, completeInterrupted: true });
  expect(second.removed.includes(m.id) && !(await loginExists(m.id)), "the interrupted deletion was not finished with the flag");
  expect((await ledgerRead(m.id))?.completed_at, "the entry was not marked complete");
});

await scenario("the reconciliation refuses a run that would remove more accounts than the limit", async () => {
  const a = await member("Synthetic Limit A");
  const b = await member("Synthetic Limit B");
  for (const m of [a, b]) await ledgerWrite(m.id, new Date(Date.now() + 1000).toISOString(), new Date(Date.now() + 2000).toISOString());
  const res = await reconcile({ ...stack, apply: true, max: 1 });
  expect(res.refused && res.removed.length === 0 && await loginExists(a.id) && await loginExists(b.id), "the limit did not hold");
  const ok = await reconcile({ ...stack, apply: true, max: 5 });
  expect(!(await loginExists(a.id)) && !(await loginExists(b.id)) && !ok.refused, "the removal did not run once the limit allowed it");
});

await scenario("a lost or rebuilt ledger bucket is restored from an export, and interrupted stays distinct from completed", async () => {
  const done = await member("Synthetic Rebuild Done");
  const half = await member("Synthetic Rebuild Half");
  const t0 = new Date(Date.now() + 1000).toISOString();
  await ledgerWrite(done.id, t0, new Date(Date.now() + 2000).toISOString());
  await ledgerWrite(half.id, t0, null);
  // The export is what the monthly routine saves outside Supabase.
  const exported = JSON.stringify({ entries: [done, half].map((m) => ({ id: m.id, started_at: t0, completed_at: m.id === done.id ? new Date(Date.now() + 2000).toISOString() : null })) });
  // The bucket entries are lost.
  for (const m of [done, half]) {
    const r = await fetch(ledgerUrl(m.id), { method: "DELETE", headers: ledgerHeaders });
    expect(r.ok, `could not remove the synthetic ledger entry: HTTP ${r.status}`);
  }
  const lost = await reconcile({ ...stack });
  expect(!(done.id in byId(lost)) && !(half.id in byId(lost)), "the entries were not really lost");
  const res = await importLedger({ ...stack, text: exported });
  expect(res.created === 2, `imported ${res.created} of 2`);
  const after = await reconcile({ ...stack });
  expect(byId(after)[done.id] === "revived" && byId(after)[half.id] === "interrupted", `after rebuild: ${byId(after)[done.id]}, ${byId(after)[half.id]}`);
  const again = await importLedger({ ...stack, text: exported });
  expect(again.created === 0 && again.kept === 2, "a second import overwrote or duplicated entries");
  await reconcile({ ...stack, apply: true, completeInterrupted: true }); // clean up the synthetic accounts
});

const failed = results.filter((r) => !r.ok);
const summary = `${results.length - failed.length} of ${results.length} scenarios passed`;
console.log("\n" + summary);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Account deletion\n${summary}\n` + results.map((r) => `- ${r.ok ? "PASS" : "FAIL"} ${r.title}${r.why ? `: ${r.why}` : ""}`).join("\n") + "\n");
}
process.exit(failed.length ? 1 : 0);
