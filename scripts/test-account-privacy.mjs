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

test("the deletion helper removes photo files only after the login is gone", async () => {
  const log = [];
  const admin = {
    from: () => ({ select: () => ({ eq: async () => ({ data: [{ storage_path: "a/p.jpg" }, { storage_path: null }] }) }) }),
    auth: { admin: { deleteUser: async (id) => (log.push("delete:" + id), { error: null }) } },
    storage: { from: (b) => ({ remove: async (p) => (log.push(`remove:${b}:${p.join(",")}`), { error: null }) }) },
  };
  const lib = load("../src/lib/account-deletion.ts", { "@/lib/photos": { PHOTO_BUCKET: "profile-photos" } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, true);
  assert.equal(JSON.stringify(log), JSON.stringify(["delete:u1", "remove:profile-photos:a/p.jpg"]));
});

test("the deletion helper leaves the photo files alone if the login delete fails", async () => {
  const log = [];
  const admin = {
    from: () => ({ select: () => ({ eq: async () => ({ data: [{ storage_path: "a/p.jpg" }] }) }) }),
    auth: { admin: { deleteUser: async () => ({ error: { message: "fk" } }) } },
    storage: { from: () => ({ remove: async () => (log.push("remove"), { error: null }) }) },
  };
  const lib = load("../src/lib/account-deletion.ts", { "@/lib/photos": { PHOTO_BUCKET: "b" } }, { console: { error() {} } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, false);
  assert.equal(log.length, 0);
});

// ── Partial failures during deletion (Codex review of PR #167) ───────────
function fakeAdmin({ lookup = { data: [{ storage_path: "u1/a.jpg" }, { storage_path: "u1/b.jpg" }], error: null }, deleteError = null, removeResults = [null], upsertError = null, queued = [] } = {}) {
  const log = [];
  let removeCall = 0;
  const admin = {
    log,
    from: (table) => ({
      select: () => ({
        eq: async () => lookup,
        then: (f) => f({ data: queued.map((storage_path) => ({ storage_path })), error: null }),
      }),
      upsert: async (rows) => (log.push(`upsert:${table}:${rows.map((r) => r.storage_path).join(",")}`), { error: upsertError }),
      delete: () => ({ in: async (_c, v) => (log.push(`clear:${v.join(",")}`), { error: null }) }),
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
function deletionLib() {
  const errors = [];
  const lib = load("../src/lib/account-deletion.ts", { "@/lib/photos": { PHOTO_BUCKET: "profile-photos" } }, {
    console: { error: (...a) => errors.push(a.join(" ")) },
  });
  return { lib, errors };
}

test("a failed photo lookup stops the deletion before anything is removed", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ lookup: { data: null, error: { message: "timeout" } } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, false);
  assert.equal(res.error, "photo_lookup_failed");
  assert.equal(admin.log.length, 0, "no login delete, no file removal");
});

test("an empty photo lookup is not an error", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ lookup: { data: [], error: null } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, true);
  assert.equal(JSON.stringify(admin.log), JSON.stringify(["deleteUser:u1"]));
});

test("a file removal that fails once is retried and nothing is left over", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ removeResults: [{ message: "503" }, null] });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, true);
  assert.equal(res.leftoverPaths.length, 0);
  assert.equal(admin.log.filter((l) => l.startsWith("remove:")).length, 2);
});

test("files that cannot be removed are queued and logged with their paths", async () => {
  const { lib, errors } = deletionLib();
  const admin = fakeAdmin({ removeResults: [{ message: "down" }] });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, true, "the account is gone, so the deletion succeeded");
  assert.equal(JSON.stringify(res.leftoverPaths), JSON.stringify(["u1/a.jpg", "u1/b.jpg"]));
  assert.equal(res.queued, true);
  assert.ok(admin.log.includes("upsert:photo_cleanup_queue:u1/a.jpg,u1/b.jpg"));
  assert.ok(errors.some((e) => e.includes("ACCOUNT_DELETE_ORPHANED_PHOTO_FILES") && e.includes("u1/a.jpg") && e.includes("u1/b.jpg")));
});

test("if the queue table is missing the paths are still in the log", async () => {
  const { lib, errors } = deletionLib();
  const admin = fakeAdmin({ removeResults: [{ message: "down" }], upsertError: { message: "relation does not exist" } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.ok, true);
  assert.equal(res.queued, false);
  assert.ok(errors.some((e) => e.includes("ACCOUNT_DELETE_ORPHANED_PHOTO_FILES") && e.includes("u1/b.jpg")));
});

test("a failed login delete touches no files and is reported", async () => {
  const { lib } = deletionLib();
  const admin = fakeAdmin({ deleteError: { message: "fk" } });
  const res = await lib.deleteMemberAccount(admin, "u1");
  assert.equal(res.error, "delete_failed");
  assert.equal(admin.log.some((l) => l.startsWith("remove:")), false);
});

test("retrying the cleanup queue removes files and clears only what went", async () => {
  const { lib } = deletionLib();
  const ok = fakeAdmin({ queued: ["u1/a.jpg"] });
  assert.equal(JSON.stringify(await lib.retryPhotoCleanup(ok)), JSON.stringify({ removed: 1, remaining: 0 }));
  assert.ok(ok.log.includes("clear:u1/a.jpg"));
  const bad = fakeAdmin({ queued: ["u1/a.jpg"], removeResults: [{ message: "down" }] });
  assert.equal(JSON.stringify(await lib.retryPhotoCleanup(bad)), JSON.stringify({ removed: 0, remaining: 1 }));
  assert.equal(bad.log.some((l) => l.startsWith("clear:")), false, "queue rows stay until the file is gone");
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
  for (const f of ["../src/app/[locale]/profile/page.tsx", "../src/app/[locale]/admin/profiles/[id]/page.tsx"]) {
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
