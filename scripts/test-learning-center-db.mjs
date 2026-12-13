// Run with: PGLITE_DIR=<folder containing node_modules/@electric-sql/pglite> node --test scripts/test-learning-center-db.mjs
//
// Runs migration 0054 for real, in an in-memory Postgres, against minimal stand-ins for the
// Supabase pieces it depends on (auth.uid(), the roles, profiles, private.may_interact()), and
// checks what row-level security, the grants, the constraints, the shelf cap and the cascade
// actually do. PGlite is NOT a project dependency: without PGLITE_DIR these tests skip.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, test } from "node:test";

const dir = process.env.PGLITE_DIR;
let PGlite = null;
if (dir) {
  const require = createRequire(path.join(dir, "x.js"));
  try {
    ({ PGlite } = await import(pathToFileURL(require.resolve("@electric-sql/pglite")).href));
  } catch {
    PGlite = null;
  }
}
const skip = PGlite ? false : "set PGLITE_DIR to run the database tests";

const MIGRATION = readFileSync(new URL("../supabase/migrations/0054_learning_center_foundations.sql", import.meta.url), "utf8");
const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const S = "00000000-0000-0000-0000-00000000000c"; // suspended
const U = "00000000-0000-0000-0000-00000000000d"; // has not confirmed 18+

const STUBS = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  -- Supabase hands every new public table to all three roles by default; the migration must take it back.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  create table public.profiles (id uuid primary key, suspended boolean not null default false);
  create table public.age_confirmations (user_id uuid primary key);
  create function public.set_updated_at() returns trigger language plpgsql as
    $$ begin new.updated_at = now(); return new; end $$;
  create schema private;
  grant usage on schema private to authenticated;
  create function private.age_confirmed() returns boolean language sql stable security definer set search_path = ''
    as $$ select exists (select 1 from public.age_confirmations where user_id = auth.uid()) $$;
  create function private.is_suspended(p_user uuid) returns boolean language sql stable security definer set search_path = ''
    as $$ select coalesce((select suspended from public.profiles where id = p_user), false) $$;
  create function private.may_interact() returns boolean language sql stable security definer set search_path = ''
    as $$ select private.age_confirmed() and not private.is_suspended(auth.uid()) $$;
  grant execute on function private.may_interact() to authenticated;
  insert into public.profiles (id, suspended) values ('${A}', false), ('${B}', false), ('${S}', true), ('${U}', false);
  insert into public.age_confirmations (user_id) values ('${A}'), ('${B}'), ('${S}');
`;

let db;
const as = async (role, uid) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? ""]);
  if (role) await db.exec(`set role ${role}`);
};
const q = async (sql, params) => (await db.query(sql, params)).rows;
const insertShelf = (uid, key, extra = "") => q(`insert into public.shelf_items (user_id, item_key${extra ? ", " + extra.split("=")[0] : ""}) values ($1, $2${extra ? ", " + extra.split("=")[1] : ""})`, [uid, key]);

before(async () => {
  if (!PGlite) return;
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(MIGRATION);
});
after(async () => { if (db) await db.close(); });

test("the migration re-runs cleanly", { skip }, async () => {
  await as(null);
  await db.exec(MIGRATION);
});

test("a member adds to and reads their own shelf; the generated kind is right", { skip }, async () => {
  await as("authenticated", A);
  await insertShelf(A, "work:W0001");
  await insertShelf(A, "resource:R0084");
  await insertShelf(A, "ref:W0040@2a");
  await insertShelf(A, "pathway:first-steps");
  const rows = await q("select item_key, kind, status, note from public.shelf_items order by item_key");
  assert.deepEqual(rows.map((r) => r.kind).sort(), ["pathway", "ref", "resource", "work"]);
  assert.ok(rows.every((r) => r.status === "saved" && r.note === ""));
});

test("nobody else can read, change, delete or write into that shelf", { skip }, async () => {
  await as("authenticated", B);
  assert.equal((await q("select * from public.shelf_items")).length, 0, "B sees nothing of A's");
  assert.equal((await db.query("update public.shelf_items set status = 'done' where user_id = $1", [A])).affectedRows, 0);
  assert.equal((await db.query("delete from public.shelf_items where user_id = $1", [A])).affectedRows, 0);
  await assert.rejects(insertShelf(A, "work:W0002"), /row-level security/i, "B cannot write a row as A");
  await as("authenticated", A);
  assert.equal((await q("select * from public.shelf_items")).length, 4, "A's shelf is untouched");
});

test("signed-out visitors have no access at all", { skip }, async () => {
  await as("anon");
  await assert.rejects(q("select * from public.shelf_items"), /permission denied/i);
  await assert.rejects(q("select * from public.learning_settings"), /permission denied/i);
  await assert.rejects(q("insert into public.shelf_items (user_id, item_key) values ($1, 'work:W0003')", [A]), /permission denied/i);
});

test("only status and note can change; the key and owner are fixed", { skip }, async () => {
  await as("authenticated", A);
  assert.equal((await db.query("update public.shelf_items set status = 'learning', note = 'שלום' where item_key = 'work:W0001'")).affectedRows, 1);
  await assert.rejects(q("update public.shelf_items set item_key = 'work:W0002' where item_key = 'work:W0001'"), /permission denied/i);
  await assert.rejects(q("update public.shelf_items set user_id = $1 where item_key = 'work:W0001'", [B]), /permission denied/i);
  await assert.rejects(q("update public.shelf_items set status = 'archived' where item_key = 'work:W0001'"), /check constraint/i);
  await assert.rejects(q("update public.shelf_items set note = $1 where item_key = 'work:W0001'", ["x".repeat(501)]), /check constraint/i);
  assert.equal((await db.query("update public.shelf_items set note = $1 where item_key = 'work:W0001'", ["x".repeat(500)])).affectedRows, 1);
});

test("malformed keys are refused by the database", { skip }, async () => {
  await as("authenticated", A);
  for (const bad of ["work:w0001", "work:W1", "ref:W0001", "x:y", "pathway:", "work:W0001 ", "resource:R00841", "ref:W0001@02a", "ref:W0001@0a", "ref:W0001@2c", "ref:W0001@3::2", "ref:W0001@1:2:3:4"]) {
    await assert.rejects(insertShelf(A, bad), /check constraint/i, bad);
  }
});

test("saving the same item twice keeps one row (the API's upsert)", { skip }, async () => {
  await as("authenticated", A);
  await q("insert into public.shelf_items (user_id, item_key) values ($1, 'work:W0001') on conflict (user_id, item_key) do nothing", [A]);
  assert.equal((await q("select * from public.shelf_items where item_key = 'work:W0001'")).length, 1);
  await assert.rejects(insertShelf(A, "work:W0001"), /unique|duplicate/i);
});

test("writes need a confirmed 18+ member who is not suspended; their own data stays theirs to read and delete", { skip }, async () => {
  await as("authenticated", U);
  await assert.rejects(insertShelf(U, "work:W0001"), /row-level security/i, "unconfirmed");
  await as("authenticated", S);
  await assert.rejects(insertShelf(S, "work:W0001"), /row-level security/i, "suspended");
  // data written before suspension stays readable and deletable by its owner
  await as(null);
  await q("insert into public.shelf_items (user_id, item_key) values ($1, 'work:W0009')", [S]);
  await as("authenticated", S);
  assert.equal((await q("select * from public.shelf_items")).length, 1);
  await assert.rejects(q("update public.shelf_items set status = 'done'"), /row-level security/i);
  assert.equal((await db.query("delete from public.shelf_items")).affectedRows, 1);
});

test("a shelf holds at most 500 items", { skip }, async () => {
  await as(null);
  await q("delete from public.shelf_items where user_id = $1", [B]);
  await q("insert into public.shelf_items (user_id, item_key) select $1, 'resource:R' || lpad(n::text, 4, '0') from generate_series(1, 500) n", [B]);
  await as("authenticated", B);
  await assert.rejects(insertShelf(B, "work:W0001"), /shelf_full/);
  assert.equal((await db.query("delete from public.shelf_items where item_key = 'resource:R0001'")).affectedRows, 1);
  await insertShelf(B, "work:W0001");
  assert.equal((await q("select count(*)::int as n from public.shelf_items"))[0].n, 500);
});

test("learning settings: defaults, validation, owner-only, upsert", { skip }, async () => {
  await as("authenticated", A);
  await q("insert into public.learning_settings (id) values ($1)", [A]);
  assert.deepEqual((await q("select timezone, location, week_starts_on from public.learning_settings"))[0], { timezone: "UTC", location: "diaspora", week_starts_on: "sunday" });
  await q("insert into public.learning_settings (id, timezone, location, week_starts_on) values ($1, 'Asia/Jerusalem', 'israel', 'monday') on conflict (id) do update set timezone = excluded.timezone, location = excluded.location, week_starts_on = excluded.week_starts_on", [A]);
  assert.equal((await q("select timezone from public.learning_settings"))[0].timezone, "Asia/Jerusalem");
  await assert.rejects(q("update public.learning_settings set location = 'moon'"), /check constraint/i);
  await assert.rejects(q("update public.learning_settings set week_starts_on = 'friday'"), /check constraint/i);
  await assert.rejects(q("update public.learning_settings set timezone = $1", ["x".repeat(65)]), /check constraint/i);
  await assert.rejects(q("update public.learning_settings set id = $1", [B]), /permission denied/i);
  await assert.rejects(q("insert into public.learning_settings (id) values ($1)", [B]), /row-level security/i);
  await as("authenticated", B);
  assert.equal((await q("select * from public.learning_settings")).length, 0);
  assert.equal((await db.query("update public.learning_settings set timezone = 'UTC'")).affectedRows, 0);
});

test("deleting a member deletes their learning data and nobody else's", { skip }, async () => {
  await as(null);
  assert.ok((await q("select count(*)::int as n from public.shelf_items where user_id = $1", [A]))[0].n > 0);
  assert.equal((await q("select count(*)::int as n from public.learning_settings where id = $1", [A]))[0].n, 1);
  await q("delete from public.profiles where id = $1", [A]);
  assert.equal((await q("select count(*)::int as n from public.shelf_items where user_id = $1", [A]))[0].n, 0);
  assert.equal((await q("select count(*)::int as n from public.learning_settings where id = $1", [A]))[0].n, 0);
  assert.equal((await q("select count(*)::int as n from public.shelf_items where user_id = $1", [B]))[0].n, 500, "B's shelf is untouched");
});

test("service role keeps full access for support and deletion jobs; authenticated cannot truncate or alter", { skip }, async () => {
  await as("authenticated", B);
  await assert.rejects(q("truncate public.shelf_items"), /permission denied/i);
  await as("service_role");
  assert.ok((await q("select count(*)::int as n from public.shelf_items"))[0].n >= 0);
});
