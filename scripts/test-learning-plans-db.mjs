// Run with: PGLITE_DIR=<folder containing node_modules/@electric-sql/pglite> node --test scripts/test-learning-plans-db.mjs
//
// Runs migrations 0064, 0076 and 0089 for real in an in-memory Postgres (same Supabase stand-ins as test-learning-center-db.mjs)
// and checks the learning plans: gate, standing, validation and bounds, one active plan, ordering and completion, cross-member
// privacy (reads, writes, deletes), no direct writes, export, delete-all and cascade.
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
const M89 = readFileSync(new URL("../supabase/migrations/0089_learning_plans.sql", import.meta.url), "utf8");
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
const gate = async (open) => { await as(null); await q("update private.feature_flags set enabled = $1 where name = 'learning_center'", [open]); };
const count = async (sql, p) => (await q(sql, p))[0].n;

const plan = (over = {}) => ({ title: "Daf with a friend", subject: "gemara", level: "beginner", language: "en", format: "mixed", sessionsPerWeek: 3, minutesPerSession: 20, goal: "Finish a perek", startDate: "2027-01-03", items: [{ key: "work:W0041" }, { key: "ref:W0041@2a" }, { key: "resource:R0084", note: "first" }], ...over });
const save = (id, p) => q("select public.learning_plan_save($1::uuid, $2::jsonb) as id", [id, JSON.stringify(p)]).then((r) => r[0].id);
const tasks = (planId) => q("select id, position, item_key, note, done_at from public.learning_plan_items where plan_id = $1 order by position", [planId]);

before(async () => {
  if (!PGlite) return;
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(M64);
  await db.exec(M77);
  await db.exec(M89);
  await q("update private.feature_flags set enabled = true where name in ('learning_center', 'learning_plans')");
});
after(async () => { if (db) await db.close(); });

test("0089 re-runs cleanly and leaves the two tables owner-readable only", { skip }, async () => {
  await as(null);
  await db.exec(M89);
  assert.equal(await count("select count(*)::int as n from pg_policies where tablename in ('learning_plans','learning_plan_items')"), 4);
  const grants = await q("select grantee, table_name, privilege_type from information_schema.role_table_grants where table_name in ('learning_plans','learning_plan_items') and grantee in ('anon','authenticated') order by 1,2,3");
  assert.deepEqual(grants.map((g) => `${g.grantee}:${g.table_name}:${g.privilege_type}`), ["authenticated:learning_plan_items:DELETE", "authenticated:learning_plan_items:SELECT", "authenticated:learning_plans:DELETE", "authenticated:learning_plans:SELECT"]);
});

test("gate closed, anon, suspended and unconfirmed members cannot write", { skip }, async () => {
  await gate(false);
  await as("authenticated", A);
  await assert.rejects(save(null, plan()), /learning_disabled/);
  await gate(true);
  await as("anon");
  await assert.rejects(save(null, plan()), /permission denied/i);
  await as("authenticated", S);
  await assert.rejects(save(null, plan()), /not_allowed/);
  await as("authenticated", U);
  await assert.rejects(save(null, plan()), /not_allowed/);
  await as(null);
  assert.equal(await count("select count(*)::int as n from public.learning_plans"), 0);
});

test("no direct insert or update: the functions are the only door", { skip }, async () => {
  await as("authenticated", A);
  await assert.rejects(q("insert into public.learning_plans (user_id, title, start_date) values ($1, 'x', '2027-01-01')", [A]), /permission denied/i);
  await assert.rejects(q("insert into public.learning_plan_items (plan_id, user_id, position, item_key) values (gen_random_uuid(), $1, 0, 'work:W0001')", [A]), /permission denied/i);
  await assert.rejects(q("update public.learning_plans set title = 'x'"), /permission denied/i);
});

test("validation: bounds, shapes, keys and notes are rejected with fixed codes", { skip }, async () => {
  await as("authenticated", A);
  const bad = [
    [{ title: "" }, /bad_title/], [{ title: "x".repeat(81) }, /bad_title/], [{ title: 5 }, /bad_title/],
    [{ sessionsPerWeek: 0 }, /bad_cadence/], [{ sessionsPerWeek: 15 }, /bad_cadence/], [{ minutesPerSession: 4 }, /bad_cadence/], [{ minutesPerSession: 241 }, /bad_cadence/],
    [{ sessionsPerWeek: 2.5 }, /bad_cadence/], [{ sessionsPerWeek: "3" }, /bad_cadence/],
    [{ startDate: "soon" }, /bad_date/], [{ startDate: "2027-02-30" }, /bad_date/], [{ startDate: "1999-01-01" }, /bad_date/],
    [{ level: "expert" }, /bad_request/], [{ format: "dance" }, /bad_request/], [{ language: "English" }, /bad_request/],
    [{ goal: "g".repeat(201) }, /bad_request/], [{ subject: "s".repeat(41) }, /bad_request/], [{ status: "deleted" }, /bad_status/],
    [{ items: "nope" }, /bad_items/], [{ items: [5] }, /bad_items/], [{ items: [{ key: "https://evil.example" }] }, /bad_key/], [{ items: [{ key: "work:W0001", note: "n".repeat(501) }] }, /bad_note/],
    [{ items: Array.from({ length: 61 }, () => ({ key: "work:W0001" })) }, /plan_full/],
    [{ items: [{ key: "work:W0001", id: "not-a-uuid" }] }, /bad_items/],
  ];
  for (const [over, re] of bad) await assert.rejects(save(null, plan(over)), re, JSON.stringify(over).slice(0, 80));
  await assert.rejects(q("select public.learning_plan_save(null, null)"), /bad_request/);
  await as(null);
  assert.equal(await count("select count(*)::int as n from public.learning_plans"), 0, "no rejected save left a row behind");
});

test("create, read back, reorder, keep completion, drop and add tasks", { skip }, async () => {
  await as("authenticated", A);
  const id = await save(null, plan());
  let t = await tasks(id);
  assert.deepEqual(t.map((x) => [x.position, x.item_key, x.note]), [[0, "work:W0041", ""], [1, "ref:W0041@2a", ""], [2, "resource:R0084", "first"]]);
  assert.equal((await q("select public.learning_plan_set_done($1, true) as ok", [t[0].id]))[0].ok, true);
  const firstDone = (await tasks(id))[0].done_at;
  assert.ok(firstDone);
  // Reorder (move the done task to the end), edit a note, drop one, add one.
  await save(id, plan({ title: "Renamed", items: [{ id: t[2].id, key: "resource:R0084", note: "edited" }, { id: t[0].id, key: "work:W0041" }, { key: "work:W0002" }] }));
  t = await tasks(id);
  assert.deepEqual(t.map((x) => [x.position, x.item_key, x.note]), [[0, "resource:R0084", "edited"], [1, "work:W0041", ""], [2, "work:W0002", ""]]);
  assert.equal(String(t[1].done_at), String(firstDone), "completion survives a reorder");
  assert.equal((await q("select title from public.learning_plans where id = $1", [id]))[0].title, "Renamed");
  // Changing what a task points at resets it.
  await save(id, plan({ items: [{ id: t[1].id, key: "work:W0003" }] }));
  t = await tasks(id);
  assert.deepEqual(t.map((x) => [x.item_key, x.done_at]), [["work:W0003", null]]);
  // Un-completing.
  await q("select public.learning_plan_set_done($1, true)", [t[0].id]);
  await q("select public.learning_plan_set_done($1, false)", [t[0].id]);
  assert.equal((await tasks(id))[0].done_at, null);
});

test("one active plan at a time; pause, archive, resume; at most 12 plans", { skip }, async () => {
  await as("authenticated", A);
  const [first] = await q("select id from public.learning_plans where user_id = $1", [A]);
  await assert.rejects(save(null, plan()), /active_plan_exists/);
  assert.equal((await q("select public.learning_plan_set_status($1, 'paused') as ok", [first.id]))[0].ok, true);
  const second = await save(null, plan({ title: "Second" }));
  await assert.rejects(q("select public.learning_plan_set_status($1, 'active')", [first.id]), /active_plan_exists/);
  await q("select public.learning_plan_set_status($1, 'archived')", [second]);
  assert.equal((await q("select public.learning_plan_set_status($1, 'active') as ok", [first.id]))[0].ok, true);
  await assert.rejects(q("select public.learning_plan_set_status($1, 'finished')", [first.id]), /bad_status/);
  for (let i = 0; i < 10; i++) await save(null, plan({ title: `P${i}`, status: "archived" }));
  assert.equal(await count("select count(*)::int as n from public.learning_plans where user_id = $1", [A]), 12);
  await assert.rejects(save(null, plan({ status: "archived" })), /too_many_plans/);
});

test("privacy: another member cannot read, change, complete, reorder or delete a member's plan", { skip }, async () => {
  await as("authenticated", B);
  assert.equal(await count("select count(*)::int as n from public.learning_plans"), 0, "B sees none of A's plans");
  assert.equal(await count("select count(*)::int as n from public.learning_plan_items"), 0, "B sees none of A's tasks");
  await as(null);
  const [{ id: planId }] = await q("select id from public.learning_plans where user_id = $1 and status = 'active'", [A]);
  const [{ id: itemId }] = await q("select id from public.learning_plan_items where plan_id = $1 limit 1", [planId]);
  await as("authenticated", B);
  await assert.rejects(save(planId, plan({ title: "Hijack" })), /not_found/);
  assert.equal((await q("select public.learning_plan_set_done($1, true) as ok", [itemId]))[0].ok, false);
  assert.equal((await q("select public.learning_plan_set_status($1, 'archived') as ok", [planId]))[0].ok, false);
  // B passes A's task id inside B's own plan: it must be treated as a new task, never moved or read.
  const mine = await save(null, plan({ title: "B plan", items: [{ id: itemId, key: "work:W0009" }] }));
  assert.equal((await tasks(mine)).length, 1);
  await q("delete from public.learning_plans where id = $1", [planId]);
  await as(null);
  assert.equal(await count("select count(*)::int as n from public.learning_plans where id = $1", [planId]), 1, "B's delete removed nothing of A's");
  assert.ok(await count("select count(*)::int as n from public.learning_plan_items where id = $1 and user_id = $2", [itemId, A]) === 1, "A's task is untouched");
  assert.equal(await count("select count(*)::int as n from public.learning_plan_items where plan_id = $1", [mine]), 1);
});

test("export includes plans and tasks; delete-all removes them and reports counts; cascade on account deletion", { skip }, async () => {
  await as("authenticated", B);
  const ex = (await q("select public.learning_export() as e"))[0].e;
  assert.equal(ex.plans.length, 1);
  assert.equal(ex.plans[0].title, "B plan");
  assert.equal(ex.plans[0].tasks.length, 1);
  assert.deepEqual(Object.keys(ex.plans[0]).sort(), ["created_at", "format", "goal", "language", "level", "minutes_per_session", "sessions_per_week", "start_date", "status", "subject", "tasks", "title", "updated_at"]);
  const del = (await q("select public.learning_delete_all() as d"))[0].d;
  assert.equal(del.plans, 1);
  await as(null);
  assert.equal(await count("select count(*)::int as n from public.learning_plans where user_id = $1", [B]), 0);
  assert.equal(await count("select count(*)::int as n from public.learning_plan_items where user_id = $1", [B]), 0);
  assert.ok(await count("select count(*)::int as n from public.learning_plans where user_id = $1", [A]) > 0, "A's plans are untouched");
  await q("delete from public.profiles where id = $1", [A]);
  assert.equal(await count("select count(*)::int as n from public.learning_plan_items where user_id = $1", [A]), 0, "cascade removes tasks");
  assert.equal(await count("select count(*)::int as n from public.learning_plans where user_id = $1", [A]), 0, "cascade removes plans");
});

test("the planner has its own fail-closed gate: Learning Center on, plans off refuses every plan write", { skip }, async () => {
  await as(null);
  await q("insert into public.profiles (id, suspended) values ('00000000-0000-0000-0000-0000000000a9', false) on conflict do nothing");
  await q("insert into public.age_confirmations (user_id) values ('00000000-0000-0000-0000-0000000000a9') on conflict do nothing");
  const A = "00000000-0000-0000-0000-0000000000a9"; // a fresh member: the cascade test above removed the first one
  assert.equal(await count("select count(*)::int as n from private.feature_flags where name = 'learning_plans'"), 1);
  await db.exec("delete from private.feature_flags where name = 'learning_plans'"); // a missing row means closed
  await as("authenticated", A);
  await assert.rejects(save(null, plan()), /learning_disabled/);
  await as(null);
  await q("insert into private.feature_flags (name, enabled) values ('learning_plans', true)");
  await as("authenticated", A);
  const id = await save(null, plan({ title: "Gate test" }));
  const [item] = await tasks(id);
  await as(null);
  await q("update private.feature_flags set enabled = false where name = 'learning_plans'");
  await as("authenticated", A);
  await assert.rejects(save(id, plan()), /learning_disabled/);
  await assert.rejects(q("select public.learning_plan_set_status($1::uuid, 'paused')", [id]), /learning_disabled/);
  await assert.rejects(q("select public.learning_plan_set_done($1::uuid, true)", [item.id]), /learning_disabled/);
  // The owner's own data stays readable, exportable and deletable with the planner off.
  assert.equal(await count("select count(*)::int as n from public.learning_plans where id = $1", [id]), 1);
  assert.ok((await q("select public.learning_export() as e"))[0].e.plans.length >= 1);
  assert.ok((await q("select public.learning_delete_all() as d"))[0].d.plans >= 1);
  await as(null);
  await q("update private.feature_flags set enabled = true where name = 'learning_plans'");
});
