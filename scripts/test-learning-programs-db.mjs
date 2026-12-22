// Run with: PGLITE_DIR=<folder containing node_modules/@electric-sql/pglite> node --test scripts/test-learning-programs-db.mjs
//
// Runs migrations 0064 and 0076 for real in an in-memory Postgres (same Supabase stand-ins as test-learning-center-db.mjs)
// and checks the program-choice table: gate, validation, owner-only access, no direct writes, export, delete-all, cascade,
// and that saving a choice never creates a learning_settings row (which would switch off the time-zone offer).
// PGlite is not a project dependency: without PGLITE_DIR these tests skip.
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
  try { ({ PGlite } = await import(pathToFileURL(require.resolve("@electric-sql/pglite")).href)); } catch { PGlite = null; }
}
const skip = PGlite ? false : "set PGLITE_DIR to run the database tests";

const M64 = readFileSync(new URL("../supabase/migrations/0064_learning_center_foundations.sql", import.meta.url), "utf8");
const M77 = readFileSync(new URL("../supabase/migrations/0076_learning_program_choices.sql", import.meta.url), "utf8");
const M81 = readFileSync(new URL("../supabase/migrations/0081_learning_programs_more_keys.sql", import.meta.url), "utf8");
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
const save = (hidden, visible) => q("select public.learning_programs_save($1::text[], $2::boolean)", [hidden, visible]);
const gate = async (open) => { await as(null); await q("update private.feature_flags set enabled = $1 where name = 'learning_center'", [open]); };
const count = async (sql, p) => (await q(sql, p))[0].n;

before(async () => {
  if (!PGlite) return;
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(M64);
  await db.exec(M77);
  await db.exec(M81);
});
after(async () => { if (db) await db.close(); });

test("0076 re-runs cleanly", { skip }, async () => {
  await as(null);
  await db.exec(M77);
  assert.equal(await count("select count(*)::int as n from pg_policies where tablename = 'learning_programs'"), 2);
});

test("0081 re-runs cleanly and lets members hide the four newer programs, within the 14-key limit", { skip }, async () => {
  await as(null);
  await db.exec(M81);
  await gate(true);
  await as("authenticated", A);
  await assert.doesNotReject(save(["dafWeekly", "yerushalmiYomi", "arukhHaShulchanYomi", "nine29"], true));
  const all = ["chumash", "tehillimMonthly", "tehillimWeekly", "tanya", "hayomYom", "rambam1", "rambam3", "seferHamitzvos", "dafYomi", "mishnahYomi", "dafWeekly", "yerushalmiYomi", "arukhHaShulchanYomi", "nine29"];
  await assert.doesNotReject(save(all, true));
  await assert.rejects(save([...all, "chumash"], true), /bad_hidden/);
  await save([], true);
});

test("gate closed, anon, suspended and unconfirmed members cannot save", { skip }, async () => {
  await gate(false);
  await as("authenticated", A);
  await assert.rejects(save([], true), /learning_disabled/);
  await gate(true);
  await as("anon");
  await assert.rejects(save([], true), /permission denied/i);
  await as("authenticated", S);
  await assert.rejects(save([], true), /not_allowed/);
  await as("authenticated", U);
  await assert.rejects(save([], true), /not_allowed/);
});

test("validation: unknown keys, duplicates, nulls and too many are rejected by the database", { skip }, async () => {
  await as("authenticated", A);
  await assert.rejects(save(["nope"], true), /bad_hidden/);
  await assert.rejects(save(["tanya", "tanya"], true), /bad_hidden/);
  await assert.rejects(save(null, true), /bad_hidden/);
  await assert.rejects(save([], null), /bad_visible/);
  await assert.rejects(save(["chumash", "tehillimMonthly", "tehillimWeekly", "tanya", "hayomYom", "rambam1", "rambam3", "seferHamitzvos", "dafYomi", "mishnahYomi", "chumash"], true), /bad_hidden/);
  await assert.doesNotReject(save(["rambam3", "chumash"], true));
  assert.deepEqual((await q("select hidden_programs from public.learning_programs where id = $1", [A]))[0].hidden_programs, ["chumash", "rambam3"], "stored in a canonical order");
});

test("choices are independent: Rambam one chapter, three chapters or both, monthly and weekly Tehillim", { skip }, async () => {
  await as("authenticated", A);
  for (const hidden of [[], ["rambam1"], ["rambam3"], ["rambam1", "rambam3"], ["tehillimMonthly"], ["tehillimWeekly"]]) {
    await save(hidden, true);
    assert.deepEqual((await q("select hidden_programs from public.learning_programs where id = $1", [A]))[0].hidden_programs, hidden);
  }
  await save([], false);
  assert.equal((await q("select today_visible from public.learning_programs where id = $1", [A]))[0].today_visible, false, "hide the whole card");
  await save([], true); // restore defaults
  const row = (await q("select hidden_programs, today_visible from public.learning_programs where id = $1", [A]))[0];
  assert.deepEqual([row.hidden_programs, row.today_visible], [[], true]);
});

test("saving a choice never creates a learning_settings row", { skip }, async () => {
  await as(null);
  assert.equal(await count("select count(*)::int as n from public.learning_settings where id = $1", [A]), 0);
});

test("no direct writes; owner-only reads", { skip }, async () => {
  await as("authenticated", A);
  await assert.rejects(q("insert into public.learning_programs (id) values ($1)", [B]), /permission denied/i);
  await assert.rejects(q("update public.learning_programs set today_visible = false"), /permission denied/i);
  await save(["tanya"], true);
  await as("authenticated", B);
  await save(["dafYomi"], true);
  assert.deepEqual((await q("select id from public.learning_programs")).map((r) => r.id), [B], "B sees only B's row");
  await as("anon");
  await assert.rejects(q("select * from public.learning_programs"), /permission denied/i);
});

test("the table check refuses a malformed row from any path (service role)", { skip }, async () => {
  await as("service_role");
  await assert.rejects(q("update public.learning_programs set hidden_programs = array['bogus'] where id = $1", [A]), /check constraint|violates/i);
});

test("export includes the choices; delete-all removes them with the rest", { skip }, async () => {
  await as("authenticated", A);
  const exp = (await q("select public.learning_export() as e"))[0].e;
  assert.deepEqual(exp.programs, { hidden_programs: ["tanya"], today_visible: true });
  const del = (await q("select public.learning_delete_all() as r"))[0].r;
  assert.equal(del.programs, 1);
  assert.equal(await count("select count(*)::int as n from public.learning_programs where id = $1", [A]), 0);
  assert.equal((await q("select public.learning_export() as e"))[0].e.programs, null, "no row: null, meaning defaults");
});

test("deleting the profile cascades", { skip }, async () => {
  await as(null);
  await q("delete from public.profiles where id = $1", [B]);
  assert.equal(await count("select count(*)::int as n from public.learning_programs"), 0);
});
