// Run with node --test scripts/test-account-privacy.mjs.
// ACCOUNT-PRIVACY-01 regression tests. Synthetic data only: no network,
// no database, no email. Stubs stand in for Supabase.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

export function load(path, dependencies = {}, globals = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, {
    URL,
    console,
    Promise,
    ...globals,
    exports,
    require: (name) => {
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected import: ${name}`);
      return dependencies[name];
    },
  });
  return exports;
}

const session = load("../src/lib/auth-session.ts");

test("password recovery ends every other session, and only the others", async () => {
  const calls = [];
  const client = { auth: { signOut: async (o) => (calls.push(o), { error: null }) } };
  assert.equal(await session.endOtherSessions(client), true);
  assert.equal(JSON.stringify(calls), JSON.stringify([{ scope: "others" }]));
});

test("a failed other-session sign-out is reported but never thrown", async () => {
  const quiet = { error() {} };
  const failing = { auth: { signOut: async () => ({ error: { message: "boom" } }) } };
  const throwing = { auth: { signOut: async () => { throw new Error("network"); } } };
  const s = load("../src/lib/auth-session.ts", {}, { console: quiet });
  assert.equal(await s.endOtherSessions(failing), false);
  assert.equal(await s.endOtherSessions(throwing), false);
});

test("the reset page calls endOtherSessions after updating the password", () => {
  const page = readFileSync(
    new URL("../src/app/[locale]/reset-password/page.tsx", import.meta.url),
    "utf8",
  );
  const update = page.indexOf("updateUser({ password })");
  const revoke = page.indexOf("endOtherSessions(supabase)");
  const success = page.indexOf("setSuccess(true)");
  assert.ok(update > 0 && revoke > update && success > revoke);
});

// ── Self-service deletion ────────────────────────────────────────────────
const NextResponse = {
  json: (body, init = {}) => ({ body, status: init.status ?? 200 }),
};

function deletionRoute({ user, profile, reports = { count: 0, error: null }, deleteResult }) {
  const deleted = [];
  const admin = {
    from: (table) => ({
      select: () => {
        const chain = {
          eq: () => chain,
          maybeSingle: async () => ({ data: profile, error: null }),
          then: (resolve) => resolve(table === "reports" ? reports : { data: [], error: null }),
        };
        return chain;
      },
    }),
  };
  const mod = load("../src/app/api/account/delete/route.ts", {
    "next/server": { NextResponse },
    "@/lib/supabase/server": {
      createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
    },
    "@/lib/supabase/admin": { createAdminClient: () => admin },
    "@/lib/account-deletion": {
      deleteMemberAccount: async (_a, id) => {
        deleted.push(id);
        return deleteResult ?? { ok: true, leftoverPaths: [], queued: false };
      },
    },
  }, { process: { env: { ACCOUNT_SELF_DELETE_ENABLED: "true" } } });
  return { mod, deleted };
}
const req = (body) => ({ json: async () => body });
const me = { id: "user-a", email: "Alef@Example.test" };
const plain = { is_admin: false, suspended: false };

test("self-deletion answers 404 until it is switched on", async () => {
  const { mod, deleted } = deletionRoute({ user: me, profile: plain });
  const off = load("../src/app/api/account/delete/route.ts", {
    "next/server": { NextResponse },
    "@/lib/supabase/server": { createClient: async () => { throw new Error("must not run"); } },
    "@/lib/supabase/admin": { createAdminClient: () => { throw new Error("must not run"); } },
    "@/lib/account-deletion": { deleteMemberAccount: async () => { throw new Error("must not run"); } },
  }, { process: { env: {} } });
  assert.equal((await off.POST(req({ confirmEmail: me.email }))).status, 404);
  assert.equal(deleted.length, 0);
  assert.equal(typeof mod.POST, "function");
});

test("self-deletion needs a session and the typed address", async () => {
  let r = deletionRoute({ user: null, profile: plain });
  assert.equal((await r.mod.POST(req({ confirmEmail: "x" }))).status, 401);
  r = deletionRoute({ user: me, profile: plain });
  assert.equal((await r.mod.POST(req({}))).status, 400);
  assert.equal((await r.mod.POST(req({ confirmEmail: "other@example.test" }))).status, 400);
  assert.equal((await r.mod.POST(req(null))).status, 400);
  assert.equal(r.deleted.length, 0);
});

test("self-deletion refuses admins, suspended members and open reports", async () => {
  for (const [profile, reports, status, error] of [
    [{ is_admin: true, suspended: false }, undefined, 403, "contact_support"],
    [{ is_admin: false, suspended: true }, undefined, 403, "contact_support"],
    [plain, { count: 2, error: null }, 409, "needs_review"],
    [plain, { count: null, error: { message: "down" } }, 500, "read_failed"],
  ]) {
    const quiet = { error() {} };
    const r = deletionRoute({ user: me, profile, reports });
    const res = await load("../src/app/api/account/delete/route.ts", {
      "next/server": { NextResponse },
      "@/lib/supabase/server": { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: me } }) } }) },
      "@/lib/supabase/admin": { createAdminClient: () => ({ from: (t) => ({ select: () => { const c = { eq: () => c, maybeSingle: async () => ({ data: profile, error: null }), then: (f) => f(t === "reports" ? (reports ?? { count: 0, error: null }) : { data: [], error: null }) }; return c; } }) }) },
      "@/lib/account-deletion": { deleteMemberAccount: async () => { r.deleted.push("called"); return { ok: true, leftoverPaths: [], queued: false }; } },
    }, { process: { env: { ACCOUNT_SELF_DELETE_ENABLED: "true" } }, console: quiet }).POST(req({ confirmEmail: me.email }));
    assert.equal(res.status, status);
    assert.equal(res.body.error, error);
    assert.equal(r.deleted.length, 0, "nothing may be deleted on a refusal");
  }
});

test("self-deletion deletes only the signed-in member, whatever the body says", async () => {
  const { mod, deleted } = deletionRoute({ user: me, profile: plain });
  const res = await mod.POST(req({ confirmEmail: " alef@example.test ", userId: "someone-else" }));
  assert.equal(res.status, 200);
  assert.equal(JSON.stringify(deleted), JSON.stringify(["user-a"]));
});

// ── Partial failures during deletion (Codex reviews of PR #167) ──────────
const PATHS = ["u1/a.jpg", "u1/b.jpg"];
function fakeAdmin({
  lookup = { data: PATHS.map((storage_path) => ({ storage_path })), error: null },
  queueError = null,        // error from writing the queue
  queueReadError = null,    // error from reading the queue
  deleteError = null,
  removeResults = [null],   // one entry per storage.remove call
  clearError = null,
  queued = [],              // rows already in the queue
  livePaths = [],           // paths a profile_photos row still owns
  liveError = null,
} = {}) {
  const log = [];
  let removeCall = 0;
  const admin = {
    log,
    from: (table) => ({
      select: () => ({
        eq: async () => (table === "profile_photos" ? lookup : { data: [], error: null }),
        in: async (_c, v) =>
          table === "profile_photos"
            ? liveError ? { data: null, error: liveError } : { data: v.filter((x) => livePaths.includes(x)).map((storage_path) => ({ storage_path })), error: null }
            : { data: [], error: null },
        then: (f) => f(queueReadError ? { data: null, error: queueReadError } : { data: queued.map((storage_path) => ({ storage_path })), error: null }),
      }),
      upsert: async (rows) => (log.push(`queue:${rows.map((r) => r.storage_path).join(",")}`), { error: queueError }),
      delete: () => ({ in: async (_c, v) => (log.push(`clear:${v.join(",")}`), { error: clearError }) }),
    }),
    auth: { admin: { deleteUser: async (id) => (log.push("deleteUser:" + id), { error: deleteError }) } },
    storage: {
      from: () => ({
        remove: async (p) => {
          const error = removeResults[Math.min(removeCall++, removeResults.length - 1)];
          log.push(`remove:${p.join(",")}:${error ? "fail" : "ok"}`);
          return { error };
        },
      }),
    },
  };
  return admin;
}
// The ledger library has its own tests (test-deletion-ledger.mjs); here it is a stub that records into `ledgerLog`.
function deletionLib({ ledgerOk = true, ledgerLog = [] } = {}) {
  const errors = [];
  const ledger = {
    recordDeletionIntent: async (_a, id) => (ledgerLog.push("intent:" + id), ledgerOk),
    markDeletionCompleted: async (_a, id) => (ledgerLog.push("completed:" + id), true),
    withdrawDeletionIntent: async (_a, id) => (ledgerLog.push("withdrawn:" + id), true),
  };
  const lib = load("../src/lib/account-deletion.ts", { "@/lib/photos": { PHOTO_BUCKET: "profile-photos" }, "@/lib/deletion-ledger": ledger }, {
    console: { error: (...a) => errors.push(a.join(" ")) },
  });
  return { lib, errors };
}
const index = (log, prefix) => log.findIndex((l) => l.startsWith(prefix));

test("a failed photo lookup stops the deletion before anything is written or removed", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ lookup: { data: null, error: { message: "timeout" } } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, false);
  assert.equal(res.error, "photo_lookup_failed");
  assert.equal(admin.log.length, 0);
});

test("the cleanup record is written BEFORE the login is deleted", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin();
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, true);
  assert.ok(index(admin.log, "queue:") >= 0);
  assert.ok(index(admin.log, "queue:") < index(admin.log, "deleteUser:"));
  assert.ok(index(admin.log, "deleteUser:") < index(admin.log, "remove:"));
  assert.ok(index(admin.log, "remove:") < index(admin.log, "clear:"), "rows cleared only after the files went");
  assert.equal(res.leftoverPaths.length, 0);
  assert.equal(res.queued, false, "nothing remains queued after a clean run");
});

test("if the cleanup record cannot be written, nothing is deleted", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ queueError: { code: "57014", message: "timeout" } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, false);
  assert.equal(res.error, "cleanup_record_failed");
  assert.equal(admin.log.some((l) => l.startsWith("deleteUser") || l.startsWith("remove")), false);
});

test("a missing queue table aborts the deletion, whatever the failure", async () => {
  for (const queueError of [
    { code: "42P01", message: 'relation "photo_cleanup_queue" does not exist' },
    { code: "57014", message: "timeout" },
  ]) {
    const { lib } = deletionLib();
    const admin = fakeAdmin({ queueError });
    const res = await lib.deleteMemberAccount(admin, "u1");
    assert.equal(res.ok, false);
    assert.ok(res.error.startsWith("cleanup_record_"));
    assert.equal(admin.log.some((l) => l.startsWith("deleteUser")), false);
  }
});

test("the admin delete route no longer has a missing-queue escape hatch", () => {
  const src = readFileSync(new URL("../src/app/api/admin/user/route.ts", import.meta.url), "utf8");
  assert.equal(/whenQueueMissing/.test(src), false);
});

test("a deletion with no photo needs no queue and still works", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ lookup: { data: [], error: null } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, true);
  assert.equal(JSON.stringify(admin.log), JSON.stringify(["deleteUser:u1"]));
});

test("a failed login delete withdraws the cleanup records and removes no file", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ deleteError: { message: "fk" } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.error, "delete_failed");
  assert.equal(admin.log.some((l) => l.startsWith("remove:")), false);
  assert.ok(index(admin.log, "clear:u1/a.jpg,u1/b.jpg") > index(admin.log, "deleteUser:"));
});

test("a file removal that fails once is retried and everything is cleared", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ removeResults: [{ message: "503" }, null] });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, true);
  assert.equal(res.leftoverPaths.length, 0);
  assert.equal(admin.log.filter((l) => l.startsWith("remove:")).length, 2);
});

test("files that cannot be removed stay queued and are logged with their paths", async () => {
  const { lib, errors } = deletionLib();
  const admin = fakeAdmin({ removeResults: [{ message: "down" }] });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, true, "the account is gone, so the deletion succeeded");
  assert.equal(JSON.stringify(res.leftoverPaths), JSON.stringify(PATHS));
  assert.equal(res.queued, true);
  assert.equal(admin.log.some((l) => l.startsWith("clear:")), false, "rows stay until the files are gone");
  assert.ok(errors.some((e) => e.includes("ACCOUNT_DELETE_ORPHANED_PHOTO_FILES") && e.includes("u1/a.jpg") && e.includes("u1/b.jpg")));
});

test("recovery is idempotent: a second attempt after a half-finished one converges", async () => {
  const { lib } = deletionLib();
  // First attempt left the rows queued (files could not be removed).
  const retry1 = fakeAdmin({ queued: PATHS });
  const r1 = await lib.retryPhotoCleanup(retry1);
  assert.equal(JSON.stringify(r1), JSON.stringify({ status: "ok", removed: 2, skippedLive: 0, remaining: 0 }));
  // Running it again, even with the rows still listed, does the same harmless thing.
  const retry2 = fakeAdmin({ queued: PATHS });
  const r2 = await lib.retryPhotoCleanup(retry2);
  assert.equal(JSON.stringify(r2), JSON.stringify(r1));
  // A row already cleared by a concurrent run leaves an empty queue, which is "ok".
  const empty = await lib.retryPhotoCleanup(fakeAdmin({ queued: [] }));
  assert.equal(JSON.stringify(empty), JSON.stringify({ status: "ok", removed: 0, skippedLive: 0, remaining: 0 }));
});

test("an unreadable queue is reported as unavailable, never as empty", async () => {
  const { lib } = deletionLib();
  const missing = await lib.retryPhotoCleanup(fakeAdmin({ queueReadError: { code: "42P01", message: "does not exist" } }));
  assert.equal(JSON.stringify(missing), JSON.stringify({ status: "unavailable", reason: "queue_missing" }));
  const broken = await lib.retryPhotoCleanup(fakeAdmin({ queueReadError: { code: "57014", message: "timeout" } }));
  assert.equal(JSON.stringify(broken), JSON.stringify({ status: "unavailable", reason: "queue_unreadable" }));
  const check = await lib.retryPhotoCleanup(fakeAdmin({ queued: PATHS, liveError: { message: "down" } }));
  assert.equal(JSON.stringify(check), JSON.stringify({ status: "unavailable", reason: "check_failed" }));
  const nothingRemoved = fakeAdmin({ queued: PATHS, liveError: { message: "down" } });
  await lib.retryPhotoCleanup(nothingRemoved);
  assert.equal(nothingRemoved.log.some((l) => l.startsWith("remove:")), false, "no removal when ownership could not be checked");
});

test("retry never removes a file a live profile photo row still owns", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ queued: PATHS, livePaths: ["u1/a.jpg"] });
  const res = await lib.retryPhotoCleanup(admin);
  assert.equal(JSON.stringify(res), JSON.stringify({ status: "ok", removed: 1, skippedLive: 1, remaining: 0 }));
  assert.ok(admin.log.includes("remove:u1/b.jpg:ok"));
  assert.equal(admin.log.some((l) => l.includes("remove:") && l.includes("u1/a.jpg")), false);
  assert.ok(admin.log.includes("clear:u1/a.jpg"), "the live path's queue row is dropped, its file kept");
});

test("a failed retry removal leaves the rows queued", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ queued: PATHS, removeResults: [{ message: "down" }] });
  const res = await lib.retryPhotoCleanup(admin);
  assert.equal(JSON.stringify(res), JSON.stringify({ status: "ok", removed: 0, skippedLive: 0, remaining: 2 }));
  assert.equal(admin.log.some((l) => l.startsWith("clear:")), false);
});

test("the deletion routes tell the caller when photo cleanup is pending", async () => {
  const { mod } = deletionRoute({ user: me, profile: plain, deleteResult: { ok: true, leftoverPaths: ["u1/a.jpg"], queued: true } });
  const res = await mod.POST(req({ confirmEmail: me.email }));
  assert.equal(res.body.photoCleanup, "pending");
  const clean = deletionRoute({ user: me, profile: plain, deleteResult: { ok: true, leftoverPaths: [], queued: false } });
  assert.equal((await clean.mod.POST(req({ confirmEmail: me.email }))).body.photoCleanup, "done");
});

// ── Phone number: never selected from profiles ───────────────────────────
const ownPhone = load("../src/lib/own-phone.ts");
function phoneClient({ rpc, direct }) {
  const calls = [];
  return {
    calls,
    rpc: async (n) => (calls.push("rpc:" + n), rpc),
    from: () => ({ select: (cols) => ({ eq: () => ({ maybeSingle: async () => (calls.push("select:" + cols), direct) }) }) }),
  };
}

test("own phone comes from my_phone() when it exists", async () => {
  const c = phoneClient({ rpc: { data: [{ phone: "+15550001", phone_verified: true }], error: null }, direct: { data: null, error: null } });
  const r = await ownPhone.readOwnPhone(c, "u1");
  assert.equal(r.phone, "+15550001");
  assert.equal(r.phone_verified, true);
  assert.equal(JSON.stringify(c.calls), JSON.stringify(["rpc:my_phone"]));
});

test("before the migration, own phone falls back to the direct read", async () => {
  const c = phoneClient({ rpc: { data: null, error: { message: "function not found" } }, direct: { data: { phone: "+15550002", phone_verified: false }, error: null } });
  const r = await ownPhone.readOwnPhone(c, "u1");
  assert.equal(r.phone, "+15550002");
  assert.equal(JSON.stringify(c.calls), JSON.stringify(["rpc:my_phone", "select:phone, phone_verified"]));
});

test("after the column is withdrawn and no function exists, nothing is shown rather than crashing", async () => {
  const c = phoneClient({ rpc: { data: null, error: { message: "nf" } }, direct: { data: null, error: { message: "permission denied" } } });
  assert.equal(await ownPhone.readOwnPhone(c, "u1"), null);
});

test("no page selects phone from the profiles table with a member session", () => {
  for (const f of ["../src/app/[locale]/(member)/profile/page.tsx", "../src/app/[locale]/(member)/admin/profiles/[id]/page.tsx"]) {
    const src = readFileSync(new URL(f, import.meta.url), "utf8");
    const selects = [...src.matchAll(/\.select\(\s*"([^"]+)"/g)].map((m) => m[1]);
    for (const cols of selects) {
      assert.ok(!/\bphone\b(?!_)/.test(cols.replace(/contact_phone/g, "")) || /^phone$/.test(cols), `${f}: ${cols}`);
    }
  }
});

// ── Foreign keys to a member must clean up with the member ───────────────
test("every foreign key to a member either cascades or is a known exception", () => {
  const dir = new URL("../supabase/migrations/", import.meta.url);
  const known = new Set(["study_sessions.proposed_by"]); // fixed by proposed migration 0054a
  const stray = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
    const sql = readFileSync(new URL(name, dir), "utf8").replace(/--.*$/gm, "");
    let table = "";
    for (const line of sql.split("\n")) {
      const t = line.match(/create table (?:if not exists )?(?:public\.)?(\w+)/i);
      if (t) table = t[1];
      const m = line.match(/^\s*(\w+)\s+uuid[^,]*references\s+(?:public\.)?(?:profiles|auth\.users)\s*(?:\([^)]*\))?(.*)$/i);
      if (m && !/on delete (cascade|set null)/i.test(m[2]) && !known.has(`${table}.${m[1]}`)) {
        stray.push(`${name}: ${table}.${m[1]}`);
      }
    }
  }
  assert.equal(stray.join("; "), "", "a new member reference would block account deletion");
});

// ── Self-delete interface ────────────────────────────────────────────────
test("DeleteAccount strings exist in all four languages with the same keys and placeholders", () => {
  const locales = ["en", "he", "fr", "es"];
  const read = (l) => JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8")).DeleteAccount;
  const en = read("en");
  const tags = (v) => (v.match(/<\/?\w+>|\{\w+\}/g) ?? []).sort().join(",");
  for (const l of locales) {
    const d = read(l);
    assert.ok(d, `${l} has DeleteAccount`);
    assert.equal(Object.keys(d).sort().join(), Object.keys(en).sort().join(), `${l} keys`);
    for (const k of Object.keys(en)) {
      assert.ok(d[k].trim().length > 0, `${l}.${k} not empty`);
      assert.equal(tags(d[k]), tags(en[k]), `${l}.${k} placeholders match en`);
    }
  }
});

test("the delete card is shown only when the flag is on, and never names contact messages or the admin log", () => {
  const page = readFileSync(new URL("../src/app/[locale]/(member)/profile/page.tsx", import.meta.url), "utf8");
  assert.match(page, /ACCOUNT_SELF_DELETE_ENABLED === "true"[\s\S]{0,80}DeleteAccountCard|ACCOUNT_SELF_DELETE_ENABLED === "true" && user\.email/);
  const card = readFileSync(new URL("../src/components/DeleteAccountCard.tsx", import.meta.url), "utf8");
  assert.match(card, /disabled=\{!matches \|\| busy\}/, "the final button needs the typed email");
  for (const l of ["en", "he", "fr", "es"]) {
    const text = JSON.stringify(JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8")).DeleteAccount);
    assert.equal(/contact form|admin log/i.test(text), false);
  }
});

test("no account is deleted unless the ledger entry was written first; a ledger failure stops it cleanly", async () => {
  const ledgerLog = [];
  const { lib } = deletionLib({ ledgerOk: false, ledgerLog });
  const admin = fakeAdmin();
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, false);
  assert.equal(res.error, "ledger_unavailable");
  assert.equal(admin.log.some((l) => l.startsWith("deleteUser:")), false, "the login must not be deleted");
  assert.equal(admin.log.some((l) => l.startsWith("remove:")), false, "no photo file may be removed");
});

test("the ledger entry is written before the login is deleted and completed after", async () => {
  const ledgerLog = [];
  const { lib } = deletionLib({ ledgerLog });
  const admin = fakeAdmin();
  assert.equal((await lib.deleteMemberAccount(admin, "u1")).ok, true);
  assert.equal(JSON.stringify(ledgerLog), JSON.stringify(["intent:u1", "completed:u1"]));
});

test("a failed login deletion withdraws the ledger entry and never marks it complete", async () => {
  const ledgerLog = [];
  const { lib } = deletionLib({ ledgerLog });
  const admin = fakeAdmin({ deleteError: { message: "boom" } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, false);
  assert.equal(JSON.stringify(ledgerLog), JSON.stringify(["intent:u1", "withdrawn:u1"]));
});
