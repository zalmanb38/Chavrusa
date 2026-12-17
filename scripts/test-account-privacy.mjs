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
