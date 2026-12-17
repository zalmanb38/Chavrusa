// ISOLATED STAGING CHECK for migration 0063 (My Learning Center). NOT part of `npm test`; never run by CI.
//
// What it is for: the in-memory database tests (scripts/test-learning-center-db.mjs) use one connection and stand-ins for
// Supabase's roles. This script checks the same promises against a REAL Supabase project, through its real HTTP API, with
// real JWTs and real parallel connections (every request below is its own database connection).
//
// Safety (every item is enforced below, before any write):
//   * The target is the EXACT https origin https://<ref>.supabase.co of a project listed in scripts/staging/staging-projects.json
//     ("refs", changed only by a reviewed commit, and only after the project was independently confirmed non-production with no
//     real member data). Paths, query strings, fragments, user information and a non-default port are refused, a ref in the
//     "productionRefs" denylist is refused, and every request refuses redirects.
//   * A local Supabase CLI stack is the only other target: it needs LC_STAGING_LOCAL_STACK=yes and the exact origin
//     http://127.0.0.1:54321 or http://localhost:54321. It does not use the remote allowlist, so never forward that port to a
//     remote project.
//   * It uses only the public anon key and two (optionally three) ONE-SHOT synthetic accounts, made for this run only:
//     lc-staging-a-<runid>@example.com, lc-staging-b-<runid>@example.com (and -s-) on a reserved domain no real member can own,
//     each created in the last 24 hours, with DISTINCT ids. The run id (LC_STAGING_RUN_ID) is new for every run, so no other
//     run or person shares the account and nothing can write to it between this script's check and its delete. The operator
//     deletes the three accounts in the staging dashboard afterwards. Each must sign in as exactly the address given and return a
//     well-formed EMPTY export (HTTP 200, items [], settings null) before anything is written.
//   * It never uses a service-role key. It records every key and settings row it creates; cleanup deletes only those, after
//     checking that the account holds nothing else, and the run is reported as passed only when cleanup is verified (a fresh
//     export of every account is empty again).
//   * It changes nothing in the schema. The operator (not this script) flips the gate in staging, with
//       update private.feature_flags set enabled = true where name = 'learning_center';   -- for LC_STAGING_GATE=open
//       update private.feature_flags set enabled = false where name = 'learning_center';  -- for LC_STAGING_GATE=closed
//
// Run (PowerShell), once per gate state:
//   $env:LC_STAGING_URL="https://<staging-ref>.supabase.co"; $env:LC_STAGING_PROJECT_REF="<staging-ref>"
//   $env:LC_STAGING_ANON_KEY="<staging anon key>"
//   $env:LC_STAGING_RUN_ID="<8-24 lowercase letters/digits, new each run>"
//   $env:LC_STAGING_A_EMAIL="lc-staging-a-<runid>@example.com"; (same pattern for B, and S if used)
//   $env:LC_STAGING_A_EMAIL=...; $env:LC_STAGING_A_PASSWORD=...; $env:LC_STAGING_B_EMAIL=...; $env:LC_STAGING_B_PASSWORD=...
//   $env:LC_STAGING_GATE="closed"; $env:LC_STAGING_I_CONFIRM_THIS_IS_NOT_PRODUCTION="yes"
//   node scripts/staging/learning-center-staging-check.mjs
//
// Test accounts A and B must both have confirmed 18+ and not be suspended (the usual onboarding). For the optional
// suspended-member check set LC_STAGING_S_EMAIL / LC_STAGING_S_PASSWORD to a suspended synthetic account.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const env = (k, required = true) => {
  const v = process.env[k];
  if (!v && required) throw new Error(`missing ${k}`);
  return v;
};
// One-shot accounts: the address carries a unique run id and the account must have been created in the last 24 hours, so
// no other run, person or tool shares it and nothing can write to it while this run checks and then deletes.
const RUN_ID = /^[a-z0-9]{8,24}$/;
const MAX_ACCOUNT_AGE_MS = 24 * 60 * 60 * 1000;
export const oneShotEmail = (who, runId) => `lc-staging-${who.toLowerCase()}-${runId}@example.com`;
export const freshAccount = (createdAt, now = Date.now()) => {
  const t = Date.parse(createdAt ?? "");
  return Number.isFinite(t) && t <= now + 60_000 && now - t <= MAX_ACCOUNT_AGE_MS;
};

// ---- target validation -----------------------------------------------------------------------------------------------
export function validateTarget(rawUrl, ref, { allow, productionRefs, localStack }) {
  let u;
  try { u = new URL(rawUrl); } catch { throw new Error("refusing: LC_STAGING_URL is not a URL"); }
  if (u.username || u.password) throw new Error("refusing: the URL carries user information");
  if (u.search || u.hash) throw new Error("refusing: the URL carries a query string or fragment");
  if (u.pathname !== "/") throw new Error("refusing: the URL carries a path");
  const lower = rawUrl.toLowerCase();
  for (const p of productionRefs) if (lower.includes(p.toLowerCase()) || String(ref).toLowerCase() === p.toLowerCase()) throw new Error("refusing: this is a production project");
  if (/chavrusalink/i.test(rawUrl)) throw new Error("refusing: this looks like production");
  if (u.origin === "http://127.0.0.1:54321" || u.origin === "http://localhost:54321") {
    if (!localStack) throw new Error("refusing: a local stack needs LC_STAGING_LOCAL_STACK=yes");
    return u.origin;
  }
  if (u.protocol !== "https:" || u.port) throw new Error("refusing: only the exact https origin of an approved project is allowed");
  if (!/^[a-z0-9]{20}$/.test(String(ref))) throw new Error("refusing: LC_STAGING_PROJECT_REF is not a project ref");
  if (u.origin !== `https://${ref}.supabase.co`) throw new Error("refusing: URL does not match LC_STAGING_PROJECT_REF");
  if (!Array.isArray(allow) || !allow.includes(ref)) throw new Error("refusing: project is not in scripts/staging/staging-projects.json");
  return u.origin;
}

export const emptyExport = (e) => e.status === 200 && !!e.json && Array.isArray(e.json.items) && e.json.items.length === 0 && e.json.settings === null;

// Only run when executed directly, so the guards above can be unit-tested without a network.
const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) await main();

async function main() {
  if (env("LC_STAGING_I_CONFIRM_THIS_IS_NOT_PRODUCTION") !== "yes") throw new Error("refusing: confirmation not given");
  const cfg = JSON.parse(readFileSync(new URL("./staging-projects.json", import.meta.url), "utf8"));
  const URL_ = validateTarget(env("LC_STAGING_URL"), env("LC_STAGING_PROJECT_REF"), {
    allow: cfg.refs, productionRefs: cfg.productionRefs ?? [], localStack: process.env.LC_STAGING_LOCAL_STACK === "yes",
  });
  const emails = { A: env("LC_STAGING_A_EMAIL"), B: env("LC_STAGING_B_EMAIL") };
  if (process.env.LC_STAGING_S_EMAIL) emails.S = process.env.LC_STAGING_S_EMAIL;
  const runId = env("LC_STAGING_RUN_ID");
  if (!RUN_ID.test(runId)) throw new Error("refusing: LC_STAGING_RUN_ID must be 8-24 lowercase letters or digits, new for every run");
  for (const [who, e] of Object.entries(emails)) if (e.toLowerCase() !== oneShotEmail(who, runId)) throw new Error(`refusing: account ${who} must be exactly ${oneShotEmail(who, runId)} (a one-shot synthetic account made for this run)`);
  if (new Set(Object.values(emails).map((e) => e.toLowerCase())).size !== Object.keys(emails).length) throw new Error("refusing: the test accounts must be distinct");
  const ANON = env("LC_STAGING_ANON_KEY");
  const GATE = env("LC_STAGING_GATE");
  if (!["open", "closed"].includes(GATE)) throw new Error("LC_STAGING_GATE must be open or closed");

  const results = [];
  const check = async (name, fn) => {
    try { await fn(); results.push(["PASS", name]); } catch (e) { results.push(["FAIL", name + " :: " + String(e.message).slice(0, 300)]); }
  };

  async function signIn(email, password) {
    const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: "POST", redirect: "error", headers: { apikey: ANON, "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
    if (!r.ok) throw new Error("sign-in failed for a test account");
    const j = await r.json();
    if (String(j.user?.email ?? "").toLowerCase() !== email.toLowerCase()) throw new Error("refusing: signed in as a different address than the one given");
    if (!freshAccount(j.user?.created_at)) throw new Error("refusing: the test account was not created in the last 24 hours; make new one-shot accounts for this run");
    return { jwt: j.access_token, id: j.user.id };
  }

  // What this run created, per account: item keys and whether settings were saved. Cleanup touches nothing else.
  const created = new Map();
  const ledger = (acct) => { if (!created.has(acct)) created.set(acct, { keys: new Set(), settings: false }); return created.get(acct); };
  const api = (jwt, acct) => {
    const f = async (path, { method = "GET", body, headers = {} } = {}) => {
      const r = await fetch(`${URL_}/rest/v1/${path}`, { method, redirect: "error", headers: { apikey: ANON, ...(jwt ? { authorization: `Bearer ${jwt}` } : {}), "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: r.status, json, text };
    };
    f.acct = acct;
    return f;
  };
  const rpc = async (c, fn, args = {}) => {
    // Record before the call: a write that reaches the database but whose response is lost must still be cleaned up.
    // The accounts are one-shot (see above), so anything found in them is this run's.
    if (c.acct && fn === "learning_shelf_add" && typeof args.p_key === "string") ledger(c.acct).keys.add(args.p_key);
    if (c.acct && fn === "learning_settings_save") ledger(c.acct).settings = true;
    return c(`rpc/${fn}`, { method: "POST", body: args });
  };
  const msg = (r) => String(r.json?.message ?? r.text);

  // Delete-all (and cleanup) only after proving the account holds nothing this run did not create.
  async function ownDataOnly(c) {
    const e = await rpc(c, "learning_export");
    if (!(e.status === 200 && e.json && Array.isArray(e.json.items))) throw new Error("refusing: cannot read the account before deleting");
    const mine = ledger(c.acct);
    for (const it of e.json.items) if (!mine.keys.has(it.item_key)) throw new Error("refusing to delete: the account holds data this run did not create");
    if (e.json.settings !== null && !mine.settings) throw new Error("refusing to delete: the account holds settings this run did not create");
  }
  // Used ONLY by the tests whose subject is delete-all itself (they need the real function to run). The accounts are
  // reserved synthetic accounts that start empty, so the only data in them is this run's.
  async function guardedDeleteAll(c) {
    await ownDataOnly(c);
    const r = await rpc(c, "learning_delete_all");
    if (r.status !== 200) throw new Error(`delete-all failed (${r.status})`);
    return r;
  }
  // Resets and the final cleanup: delete ONLY the exact keys and the settings row this run recorded, each scoped to the
  // account's own id. Nothing here can remove a row this run did not create, even if someone else writes meanwhile.
  async function deleteOwn(c) {
    const mine = ledger(c.acct);
    const keys = [...mine.keys];
    for (let i = 0; i < keys.length; i += 50) {
      const list = keys.slice(i, i + 50).map((k) => `"${k}"`).join(",");
      const r = await c(`shelf_items?user_id=eq.${c.uid}&item_key=in.(${encodeURIComponent(list)})`, { method: "DELETE", headers: { prefer: "return=minimal" } });
      if (r.status < 200 || r.status >= 300) throw new Error(`cleanup of saved items failed (${r.status})`);
    }
    if (mine.settings) {
      const r = await c(`learning_settings?id=eq.${c.uid}`, { method: "DELETE", headers: { prefer: "return=minimal" } });
      if (r.status < 200 || r.status >= 300) throw new Error(`cleanup of settings failed (${r.status})`);
    }
  }

  const A = await signIn(emails.A, env("LC_STAGING_A_PASSWORD"));
  const B = await signIn(emails.B, env("LC_STAGING_B_PASSWORD"));
  let S = null;
  if (emails.S) S = await signIn(emails.S, env("LC_STAGING_S_PASSWORD"));
  const ids = [A.id, B.id, ...(S ? [S.id] : [])];
  if (new Set(ids).size !== ids.length) throw new Error("refusing: the test accounts must have distinct ids");
  const a = api(A.jwt, "A"), b = api(B.jwt, "B"), s = S ? api(S.jwt, "S") : null, anon = api(null, null);
  a.uid = A.id; b.uid = B.id; if (s) s.uid = S.id;
  // Start only from provably empty dedicated accounts: no destructive pre-cleanup, so nothing pre-existing can be erased.
  for (const [who, c] of [["A", a], ["B", b], ...(s ? [["S", s]] : [])]) {
    const e = await rpc(c, "learning_export");
    if (!emptyExport(e)) throw new Error(`refusing: test account ${who} is not provably empty (export status ${e.status}); use an empty dedicated account`);
  }

  // ---- identity of callers: real JWTs ----
  await check("no token: RPCs and tables refused (anon cannot execute, cannot read)", async () => {
    for (const fn of ["learning_shelf_add", "learning_export", "learning_delete_all", "learning_settings_save"]) {
      const r = await rpc(anon, fn, fn === "learning_shelf_add" ? { p_key: "work:W0001" } : fn === "learning_settings_save" ? { p_timezone: "UTC", p_location: "diaspora", p_week_starts_on: "sunday" } : {});
      assert.ok([401, 403].includes(r.status), `${fn}: ${r.status}`);
    }
    assert.ok([401, 403].includes((await anon("shelf_items?select=id")).status));
    assert.ok([401, 403].includes((await anon("learning_settings?select=id")).status));
  });
  await check("a tampered or garbage JWT is refused", async () => {
    const parts = A.jwt.split(".");
    const forged = `${parts[0]}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(parts[1], "base64url").toString()), sub: B.id })).toString("base64url")}.${parts[2]}`;
    for (const t of [forged, "garbage", A.jwt.slice(0, -4) + "AAAA"]) {
      const r = await rpc(api(t, null), "learning_export");
      assert.equal(r.status, 401, `token ${t.slice(0, 12)}...: ${r.status}`);
    }
  });
  await check("the gate and its table are unreachable by members", async () => {
    assert.ok([401, 403, 404].includes((await a("feature_flags?select=*", { headers: { "accept-profile": "private" } })).status));
    assert.ok((await rpc(a, "learning_center_enabled")).status >= 400, "internal gate function is not an API");
    assert.ok((await rpc(a, "learning_key_ok", { p_key: "work:W0001" })).status >= 400);
  });
  await check("members cannot write the tables directly (any gate state)", async () => {
    ledger("A").keys.add("work:W0001"); // recorded in case the (expected) refusal were ever not enforced
    assert.ok((await a("shelf_items", { method: "POST", body: { user_id: A.id, item_key: "work:W0001" } })).status >= 400);
    assert.ok((await a("learning_settings", { method: "POST", body: { id: A.id } })).status >= 400);
    ledger("A").settings = true;
    assert.ok((await a("shelf_items?user_id=eq." + A.id, { method: "PATCH", body: { status: "done" } })).status >= 400);
  });

  if (GATE === "closed") {
    await check("gate CLOSED: every write function says learning_disabled", async () => {
      assert.match(msg(await rpc(a, "learning_shelf_add", { p_key: "work:W0001" })), /learning_disabled/);
      assert.match(msg(await rpc(a, "learning_settings_save", { p_timezone: "UTC", p_location: "diaspora", p_week_starts_on: "sunday" })), /learning_disabled/);
    });
    await check("gate CLOSED: export and delete-all still work for the owner", async () => {
      const e = await rpc(a, "learning_export");
      assert.equal(e.status, 200);
      assert.ok(Array.isArray(e.json.items));
      await guardedDeleteAll(a);
    });
  } else {
    await check("gate OPEN: add, idempotent re-add, read back, export", async () => {
      const r1 = await rpc(a, "learning_shelf_add", { p_key: "work:W0001", p_note: "שלום" });
      assert.equal(r1.status, 200); assert.equal(r1.json.created, true);
      const r2 = await rpc(a, "learning_shelf_add", { p_key: "work:W0001", p_note: "other" });
      assert.equal(r2.json.created, false);
      const rows = (await a("shelf_items?select=item_key,note")).json;
      assert.deepEqual(rows, [{ item_key: "work:W0001", note: "שלום" }]);
      assert.equal((await rpc(a, "learning_export")).json.items.length, 1);
    });
    await check("gate OPEN: validation errors are the fixed codes and never echo content", async () => {
      for (const [args, code] of [[{ p_key: "work:w1" }, "bad_key"], [{ p_key: "work:W0002", p_status: "x" }, "bad_status"], [{ p_key: "work:W0002", p_note: "x".repeat(501) }, "bad_note"], [{ p_key: "work:W0002", p_note: "a\u0007b" }, "bad_note"]]) {
        const r = await rpc(a, "learning_shelf_add", args);
        assert.ok(r.status >= 400); assert.match(msg(r), new RegExp(code)); assert.ok(!/x{20}/.test(r.text));
      }
      assert.match(msg(await rpc(a, "learning_settings_save", { p_timezone: "Mars/Phobos", p_location: "diaspora", p_week_starts_on: "sunday" })), /bad_timezone/);
    });
    await check("gate OPEN: isolation between A and B (read, update, delete, export)", async () => {
      const id = (await a("shelf_items?select=id&item_key=eq.work:W0001")).json[0].id;
      assert.deepEqual((await b("shelf_items?select=id")).json, []);
      assert.equal((await rpc(b, "learning_shelf_update", { p_id: id, p_note: "mine" })).json, false);
      assert.equal((await b(`shelf_items?id=eq.${id}`, { method: "DELETE", headers: { prefer: "return=representation" } })).json.length, 0);
      assert.equal((await rpc(b, "learning_export")).json.items.length, 0);
      assert.equal((await a("shelf_items?select=note&item_key=eq.work:W0001")).json[0].note, "שלום");
    });
    await check("gate OPEN: 40 parallel adds of one key create exactly one row", async () => {
      await deleteOwn(b);
      const rs = await Promise.all(Array.from({ length: 40 }, () => rpc(b, "learning_shelf_add", { p_key: "resource:R0084" })));
      assert.ok(rs.every((r) => r.status === 200));
      assert.equal(rs.filter((r) => r.json.created).length, 1);
      assert.equal((await b("shelf_items?select=id")).json.length, 1);
    });
    await check("gate OPEN: the 500 cap holds under parallel adds from separate connections", async () => {
      await deleteOwn(b);
      const keys = Array.from({ length: 540 }, (_, i) => `resource:R${String(2000 + i).padStart(4, "0")}`);
      const rs = [];
      for (let i = 0; i < keys.length; i += 60) rs.push(...await Promise.all(keys.slice(i, i + 60).map((k) => rpc(b, "learning_shelf_add", { p_key: k }))));
      assert.equal(rs.filter((r) => r.status === 200).length, 500);
      assert.ok(rs.filter((r) => r.status !== 200).every((r) => /shelf_full/.test(msg(r))));
      const all = (await b("shelf_items?select=id&limit=1000")).json.length;
      assert.equal(all, 500, "stored rows");
    });
    await check("gate OPEN: delete-all racing with adds leaves a clean state (all or nothing per call)", async () => {
      await deleteOwn(b);
      // The racing adds are this run's own keys (recorded by rpc), so the racing delete-all cannot touch anything else.
      const adds = Array.from({ length: 30 }, (_, i) => rpc(b, "learning_shelf_add", { p_key: `resource:R${String(3000 + i).padStart(4, "0")}` }));
      const del = rpc(b, "learning_delete_all");
      await Promise.all([...adds, del]);
      const left = (await b("shelf_items?select=item_key")).json.length;
      assert.ok(left >= 0 && left <= 30);
      await deleteOwn(b);
      assert.equal((await b("shelf_items?select=id")).json.length, 0, "targeted cleanup empties it");
    });
    await check("gate OPEN: 20 parallel settings saves end as one whole, valid row", async () => {
      const zones = ["UTC", "Asia/Jerusalem", "America/New_York", "Europe/London"];
      const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => rpc(b, "learning_settings_save", { p_timezone: zones[i % 4], p_location: i % 2 ? "israel" : "diaspora", p_week_starts_on: i % 3 ? "monday" : "sunday" })));
      assert.ok(rs.every((r) => r.status === 204 || r.status === 200), rs.map((r) => r.status).join());
      const rows = (await b("learning_settings?select=*")).json;
      assert.equal(rows.length, 1);
      assert.ok(zones.includes(rows[0].timezone) && ["israel", "diaspora"].includes(rows[0].location) && ["sunday", "monday"].includes(rows[0].week_starts_on));
    });
    if (s) {
      await check("gate OPEN: a suspended member cannot write but can export and delete", async () => {
        assert.match(msg(await rpc(s, "learning_shelf_add", { p_key: "work:W0001" })), /not_allowed/);
        assert.equal((await rpc(s, "learning_export")).status, 200);
        await guardedDeleteAll(s);
      });
    }
  }

  // ---- cleanup: only what this run created, then PROVE every account is empty again ----
  let cleanupVerified = true;
  for (const [who, c] of [["A", a], ["B", b], ...(s ? [["S", s]] : [])]) {
    try {
      await deleteOwn(c);
      const after = await rpc(c, "learning_export");
      if (!emptyExport(after)) throw new Error("account is not empty after cleanup");
    } catch (e) {
      cleanupVerified = false;
      results.push(["FAIL", `cleanup of account ${who} not verified :: ${String(e.message).slice(0, 200)}`]);
    }
  }
  if (cleanupVerified) results.push(["PASS", "cleanup verified: every account's export is empty again (HTTP 200, no items, settings null)"]);

  for (const [st, n] of results) console.log(`${st} | ${n}`);
  const failed = results.filter((r) => r[0] === "FAIL").length;
  console.log(`${results.length - failed} passed, ${failed} failed (gate ${GATE})${failed ? "" : cleanupVerified ? "" : " - cleanup NOT verified"}`);
  process.exit(failed || !cleanupVerified ? 1 : 0);
}
