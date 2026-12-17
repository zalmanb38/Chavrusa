// Run with node --test scripts/test-account-privacy.mjs.
// ACCOUNT-PRIVACY-01 regression tests. Synthetic data only: no network,
// no database, no email. Stubs stand in for Supabase.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
        return deleteResult ?? { ok: true };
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
      "@/lib/account-deletion": { deleteMemberAccount: async () => { r.deleted.push("called"); return { ok: true }; } },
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
