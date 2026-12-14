// ISOLATED STAGING CHECK for migration 0054 (My Learning Center). NOT part of `npm test`; never run by CI.
//
// What it is for: the in-memory database tests (scripts/test-learning-center-db.mjs) use one connection and stand-ins for
// Supabase's roles. This script checks the same promises against a REAL Supabase project, through its real HTTP API, with
// real JWTs and real parallel connections (every request below is its own database connection).
//
// Safety:
//   * It must be pointed at an isolated STAGING Supabase project created for this purpose, with migration 0054 applied
//     there by an authorized person. It refuses to run without LC_STAGING_I_CONFIRM_THIS_IS_NOT_PRODUCTION=yes and
//     refuses any URL containing "chavrusalink".
//   * It uses only the public anon key and two throw-away TEST accounts (A and B). It never uses a service-role key and
//     never reads or writes anyone else's data. It deletes what it created at the end through the owners' own delete-all.
//   * It changes nothing in the schema. The operator (not this script) flips the gate in staging, with
//       update private.feature_flags set enabled = true where name = 'learning_center';   -- for LC_STAGING_GATE=open
//       update private.feature_flags set enabled = false where name = 'learning_center';  -- for LC_STAGING_GATE=closed
//
// Run (PowerShell), once per gate state:
//   $env:LC_STAGING_URL="https://<staging-ref>.supabase.co"; $env:LC_STAGING_ANON_KEY="<staging anon key>"
//   $env:LC_STAGING_A_EMAIL=...; $env:LC_STAGING_A_PASSWORD=...; $env:LC_STAGING_B_EMAIL=...; $env:LC_STAGING_B_PASSWORD=...
//   $env:LC_STAGING_PROJECT_REF="<staging-ref>"   (the URL must be exactly <ref>.supabase.co or a local stack)
//   The ref must be listed in scripts/staging/staging-projects.json (a reviewed commit) and is never a production project.
//   Test account emails must be lc-staging-a@example.com / lc-staging-b@example.com style (a reserved domain, so they can
//   never be real members) and the accounts must return a well-formed, EMPTY export when the run starts.
//   $env:LC_STAGING_GATE="closed"; $env:LC_STAGING_I_CONFIRM_THIS_IS_NOT_PRODUCTION="yes"
//   node scripts/staging/learning-center-staging-check.mjs
//
// Test accounts A and B must both have confirmed 18+ and not be suspended (the usual onboarding). For the optional
// suspended-member check set LC_STAGING_S_EMAIL / LC_STAGING_S_PASSWORD to a suspended test account.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const env = (k, required = true) => {
  const v = process.env[k];
  if (!v && required) throw new Error(`missing ${k}`);
  return v;
};
if (env("LC_STAGING_I_CONFIRM_THIS_IS_NOT_PRODUCTION") !== "yes") throw new Error("refusing: confirmation not given");
const URL_ = env("LC_STAGING_URL").replace(/\/$/, "");
if (/chavrusalink/i.test(URL_)) throw new Error("refusing: this looks like production");
// The operator must name the staging project explicitly, and the URL must be exactly that project (or a local stack).
// A production project's address can never pass unless someone types it here as "staging" on purpose.
const REF = env("LC_STAGING_PROJECT_REF");
const host = new URL(URL_).host;
const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
if (!(host === `${REF}.supabase.co` || LOCAL)) throw new Error("refusing: URL does not match LC_STAGING_PROJECT_REF");
// The operator's own typing is not trusted on its own: the project must ALSO be listed in the committed allowlist
// (scripts/staging/staging-projects.json, changed only by a reviewed commit) and must not be a known production project.
const PRODUCTION_REFS = ["pjlzngbaroswqgcvynro"];
if (PRODUCTION_REFS.includes(REF.toLowerCase()) || PRODUCTION_REFS.some((p) => host.toLowerCase().includes(p))) throw new Error("refusing: this is a production project");
if (!LOCAL) {
  const allow = JSON.parse(readFileSync(new URL("./staging-projects.json", import.meta.url), "utf8")).refs;
  if (!Array.isArray(allow) || !allow.includes(REF)) throw new Error("refusing: project is not in scripts/staging/staging-projects.json");
}
// The two accounts must be synthetic by construction: example.com is a reserved domain no real member can own,
// so a real member's data can never be touched (a name prefix alone could be registered by anyone).
for (const k of ["LC_STAGING_A_EMAIL", "LC_STAGING_B_EMAIL"]) if (!/^lc-staging-[^@\s]+@example\.com$/i.test(env(k))) throw new Error(`refusing: ${k} must be a synthetic account lc-staging-...@example.com`);
const ANON = env("LC_STAGING_ANON_KEY");
const GATE = env("LC_STAGING_GATE");
if (!["open", "closed"].includes(GATE)) throw new Error("LC_STAGING_GATE must be open or closed");

const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push(["PASS", name]); } catch (e) { results.push(["FAIL", name + " :: " + String(e.message).slice(0, 300)]); }
};

async function signIn(email, password) {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  if (!r.ok) throw new Error("sign-in failed for a test account");
  const j = await r.json();
  return { jwt: j.access_token, id: j.user.id };
}
const api = (jwt) => async (path, { method = "GET", body, headers = {} } = {}) => {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { method, headers: { apikey: ANON, ...(jwt ? { authorization: `Bearer ${jwt}` } : {}), "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, json, text };
};
const rpc = (c, fn, args = {}) => c(`rpc/${fn}`, { method: "POST", body: args });
const msg = (r) => String(r.json?.message ?? r.text);

const A = await signIn(env("LC_STAGING_A_EMAIL"), env("LC_STAGING_A_PASSWORD"));
const B = await signIn(env("LC_STAGING_B_EMAIL"), env("LC_STAGING_B_PASSWORD"));
const a = api(A.jwt), b = api(B.jwt), anon = api(null);
// Start only from empty dedicated accounts: no destructive pre-cleanup, so nothing pre-existing can be erased.
for (const [who, c] of [["A", a], ["B", b]]) {
  const e = await rpc(c, "learning_export");
  // Fail closed: anything other than a well-formed, provably empty export stops the run before any write or delete.
  const ok = e.status === 200 && e.json && Array.isArray(e.json.items) && e.json.items.length === 0 && (e.json.settings === null || e.json.settings === undefined);
  if (!ok) throw new Error(`refusing: test account ${who} is not provably empty (export status ${e.status}); use an empty dedicated account`);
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
    const r = await rpc(api(t), "learning_export");
    assert.equal(r.status, 401, `token ${t.slice(0, 12)}...: ${r.status}`);
  }
});
await check("the gate and its table are unreachable by members", async () => {
  assert.ok([401, 403, 404].includes((await a("feature_flags?select=*", { headers: { "accept-profile": "private" } })).status));
  assert.ok((await rpc(a, "learning_center_enabled")).status >= 400, "internal gate function is not an API");
  assert.ok((await rpc(a, "learning_key_ok", { p_key: "work:W0001" })).status >= 400);
});
await check("members cannot write the tables directly (any gate state)", async () => {
  assert.ok((await a("shelf_items", { method: "POST", body: { user_id: A.id, item_key: "work:W0001" } })).status >= 400);
  assert.ok((await a("learning_settings", { method: "POST", body: { id: A.id } })).status >= 400);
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
    assert.equal((await rpc(a, "learning_delete_all")).status, 200);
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
    await rpc(b, "learning_delete_all");
    const rs = await Promise.all(Array.from({ length: 40 }, () => rpc(b, "learning_shelf_add", { p_key: "resource:R0084" })));
    assert.ok(rs.every((r) => r.status === 200));
    assert.equal(rs.filter((r) => r.json.created).length, 1);
    assert.equal((await b("shelf_items?select=id")).json.length, 1);
  });
  await check("gate OPEN: the 500 cap holds under parallel adds from separate connections", async () => {
    await rpc(b, "learning_delete_all");
    const keys = Array.from({ length: 540 }, (_, i) => `resource:R${String(2000 + i).padStart(4, "0")}`);
    const rs = [];
    for (let i = 0; i < keys.length; i += 60) rs.push(...await Promise.all(keys.slice(i, i + 60).map((k) => rpc(b, "learning_shelf_add", { p_key: k }))));
    assert.equal(rs.filter((r) => r.status === 200).length, 500);
    assert.ok(rs.filter((r) => r.status !== 200).every((r) => /shelf_full/.test(msg(r))));
    const all = (await b("shelf_items?select=id&limit=1000")).json.length;
    assert.equal(all, 500, "stored rows");
  });
  await check("gate OPEN: delete-all racing with adds leaves a clean state (all or nothing per call)", async () => {
    await rpc(b, "learning_delete_all");
    const adds = Array.from({ length: 30 }, (_, i) => rpc(b, "learning_shelf_add", { p_key: `resource:R${String(3000 + i).padStart(4, "0")}` }));
    const del = rpc(b, "learning_delete_all");
    await Promise.all([...adds, del]);
    const left = (await b("shelf_items?select=item_key")).json.length;
    assert.ok(left >= 0 && left <= 30);
    assert.equal((await rpc(b, "learning_delete_all")).status, 200);
    assert.equal((await b("shelf_items?select=id")).json.length, 0, "a final delete-all always empties it");
  });
  await check("gate OPEN: 20 parallel settings saves end as one whole, valid row", async () => {
    const zones = ["UTC", "Asia/Jerusalem", "America/New_York", "Europe/London"];
    const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => rpc(b, "learning_settings_save", { p_timezone: zones[i % 4], p_location: i % 2 ? "israel" : "diaspora", p_week_starts_on: i % 3 ? "monday" : "sunday" })));
    assert.ok(rs.every((r) => r.status === 204 || r.status === 200), rs.map((r) => r.status).join());
    const rows = (await b("learning_settings?select=*")).json;
    assert.equal(rows.length, 1);
    assert.ok(zones.includes(rows[0].timezone) && ["israel", "diaspora"].includes(rows[0].location) && ["sunday", "monday"].includes(rows[0].week_starts_on));
  });
  if (process.env.LC_STAGING_S_EMAIL) {
    await check("gate OPEN: a suspended member cannot write but can export and delete", async () => {
      // Same safety as A and B: synthetic reserved-domain account, and provably empty before anything is called.
      if (!/^lc-staging-[^@\s]+@example\.com$/i.test(env("LC_STAGING_S_EMAIL"))) throw new Error("refusing: LC_STAGING_S_EMAIL must be a synthetic account lc-staging-...@example.com");
      const S = await signIn(env("LC_STAGING_S_EMAIL"), env("LC_STAGING_S_PASSWORD"));
      const s = api(S.jwt);
      const e0 = await rpc(s, "learning_export");
      if (!(e0.status === 200 && e0.json && Array.isArray(e0.json.items) && e0.json.items.length === 0 && (e0.json.settings === null || e0.json.settings === undefined))) throw new Error("refusing: suspended test account is not provably empty");
      assert.match(msg(await rpc(s, "learning_shelf_add", { p_key: "work:W0001" })), /not_allowed/);
      assert.equal((await rpc(s, "learning_export")).status, 200);
      assert.equal((await rpc(s, "learning_delete_all")).status, 200);
    });
  }
}

await rpc(a, "learning_delete_all"); await rpc(b, "learning_delete_all");
for (const [s, n] of results) console.log(`${s} | ${n}`);
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(`${results.length - failed} passed, ${failed} failed (gate ${GATE})`);
process.exit(failed ? 1 : 0);
