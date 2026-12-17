// Run with: PGLITE_DIR=<folder containing node_modules/@electric-sql/pglite> node --test scripts/test-learning-center-db.mjs
//
// Runs migration 0064 for real, in an in-memory Postgres, against minimal stand-ins for the Supabase pieces it depends on
// (auth.uid(), the roles, profiles, private.may_interact()), and checks what the gate, the write functions, row-level
// security, the grants, the constraints, the shelf cap, atomic deletion and the cascade actually do.
// PGlite is NOT a project dependency: without PGLITE_DIR these tests skip.
// Limit: PGlite is a single connection, so true multi-session races cannot be exercised here; concurrency is covered by
// issuing simultaneous calls (which serialise) and by asserting the per-member advisory lock is taken in the functions.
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

const MIGRATION = readFileSync(new URL("../supabase/migrations/0064_learning_center_foundations.sql", import.meta.url), "utf8");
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
const add = (key, status, note) => q("select public.learning_shelf_add($1, coalesce($2, 'saved'), coalesce($3, '')) as r", [key, status ?? null, note ?? null]).then((r) => r[0].r);
const gate = async (open) => { await as(null); await q("update private.feature_flags set enabled = $1 where name = 'learning_center'", [open]); };
const count = async (sql, p) => (await q(sql, p))[0].n;

before(async () => {
  if (!PGlite) return;
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(MIGRATION);
});
after(async () => { if (db) await db.close(); });

test("the migration re-runs cleanly and a re-run never changes the chosen gate state", { skip }, async () => {
  await as(null);
  await db.exec(MIGRATION);
  assert.equal(await count("select count(*)::int as n from private.feature_flags where name = 'learning_center' and enabled = false"), 1, "ships closed");
  await gate(true);
  await db.exec(MIGRATION);
  assert.equal(await count("select count(*)::int as n from private.feature_flags where name = 'learning_center' and enabled = true"), 1, "re-run keeps it open");
  await gate(false);
});

test("fail closed: the gate is closed by default, and a missing row also means closed", { skip }, async () => {
  await as(null);
  assert.equal((await q("select private.learning_center_enabled() as e"))[0].e, false);
  await q("delete from private.feature_flags where name = 'learning_center'");
  assert.equal((await q("select private.learning_center_enabled() as e"))[0].e, false, "no row = closed");
  await q("insert into private.feature_flags (name, enabled) values ('learning_center', false)");
});

test("gate closed: a member cannot write by any route, even calling Supabase directly", { skip }, async () => {
  await as("authenticated", A);
  await assert.rejects(add("work:W0001"), /learning_disabled/);
  await assert.rejects(q("select public.learning_settings_save('UTC','diaspora','sunday')"), /learning_disabled/);
  await assert.rejects(q("select public.learning_shelf_update($1, 'done', null)", ["00000000-0000-0000-0000-0000000000f1"]), /learning_disabled/);
  await assert.rejects(q("insert into public.shelf_items (user_id, item_key) values ($1, 'work:W0001')", [A]), /permission denied/i);
  await assert.rejects(q("insert into public.learning_settings (id) values ($1)", [A]), /permission denied/i);
  await assert.rejects(q("update public.shelf_items set status = 'done'"), /permission denied/i);
  assert.equal(await count("select count(*)::int as n from public.shelf_items"), 0);
});

test("the gate and the validators are not reachable by members", { skip }, async () => {
  await as("authenticated", A);
  await assert.rejects(q("select private.learning_center_enabled()"), /permission denied/i);
  await assert.rejects(q("select * from private.feature_flags"), /permission denied/i);
  await assert.rejects(q("update private.feature_flags set enabled = true"), /permission denied/i);
  await assert.rejects(q("select private.learning_key_ok('work:W0001')"), /permission denied/i);
  await as("anon");
  for (const f of ["public.learning_shelf_add('work:W0001')", "public.learning_export()", "public.learning_delete_all()", "public.learning_settings_save('UTC','diaspora','sunday')"]) {
    await assert.rejects(q(`select ${f}`), /permission denied/i, `anon: ${f}`);
  }
});

test("every function is hardened: empty search_path, executable only by signed-in members", { skip }, async () => {
  await as(null);
  const rows = await q(`select p.proname, p.prosecdef, p.proconfig::text as cfg, has_function_privilege('anon', p.oid, 'execute') as anon_exec,
      has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.proname in ('learning_shelf_add','learning_shelf_update','learning_settings_save','learning_export','learning_delete_all','learning_center_enabled','learning_key_ok','learning_note_ok')`);
  assert.equal(rows.length, 8);
  const internal = ["learning_center_enabled", "learning_key_ok", "learning_note_ok"];
  for (const r of rows) {
    assert.match(r.cfg ?? "", /search_path=\\?"\\?"/, `${r.proname} has an empty search_path`);
    assert.equal(r.anon_exec, false, `${r.proname} not executable by anon`);
    assert.equal(r.auth_exec, !internal.includes(r.proname), `${r.proname}: members may call it only if it is part of the API`);
  }
  assert.equal(rows.find((r) => r.proname === "learning_export").prosecdef, false, "export uses the caller's own rights");
  for (const n of ["learning_shelf_add", "learning_shelf_update", "learning_settings_save", "learning_delete_all", "learning_center_enabled"]) assert.equal(rows.find((r) => r.proname === n).prosecdef, true, n);
});

test("gate open: add, read, idempotent re-add that never overwrites", { skip }, async () => {
  await gate(true);
  await as("authenticated", A);
  assert.equal((await add("work:W0001")).created, true);
  await add("resource:R0084");
  await add("ref:W0040@2a", "learning", "מה שלומך");
  await add("pathway:first-steps");
  await add("resource:R0285-S1");
  await add("resource:I01");
  await add("work:W12345");
  const again = await add("ref:W0040@2a", "done", "different");
  assert.equal(again.created, false, "second add is a no-op");
  const rows = await q("select item_key, kind, status, note from public.shelf_items order by item_key");
  assert.equal(rows.length, 7);
  assert.deepEqual(rows.find((r) => r.item_key === "ref:W0040@2a"), { item_key: "ref:W0040@2a", kind: "ref", status: "learning", note: "מה שלומך" });
  assert.deepEqual([...new Set(rows.map((r) => r.kind))].sort(), ["pathway", "ref", "resource", "work"]);
});

test("simultaneous adds: duplicates make one row; the cap holds under a burst", { skip }, async () => {
  await as("authenticated", B);
  const results = await Promise.all(Array.from({ length: 6 }, () => add("work:W0002")));
  assert.equal(results.filter((r) => r.created).length, 1);
  assert.equal(await count("select count(*)::int as n from public.shelf_items where item_key = 'work:W0002'"), 1);
  await as(null);
  await q("delete from public.shelf_items where user_id = $1", [B]);
  await as("authenticated", B);
  const burst = await Promise.allSettled(Array.from({ length: 520 }, (_, i) => add(`resource:R${String(1000 + i).padStart(4, "0")}`)));
  assert.equal(burst.filter((r) => r.status === "fulfilled").length, 500);
  assert.ok(burst.filter((r) => r.status === "rejected").every((r) => /shelf_full/.test(String(r.reason))));
  assert.equal(await count("select count(*)::int as n from public.shelf_items"), 500);
  // a full shelf still answers a repeat save (idempotent), refuses new items, and frees up on removal
  assert.equal((await add("resource:R1000")).created, false);
  await assert.rejects(add("work:W0001"), /shelf_full/);
  assert.equal((await db.query("delete from public.shelf_items where item_key = 'resource:R1000'")).affectedRows, 1);
  assert.equal((await add("work:W0001")).created, true);
  assert.equal((MIGRATION.match(/pg_advisory_xact_lock\(hashtextextended\(v_uid::text, 54\)\)/g) ?? []).length, 4, "add, update, settings save and delete-all all take the same per-member lock");
});

test("validation lives in the database: shapes, status, notes, time zones, enumerations", { skip }, async () => {
  await as("authenticated", A);
  for (const bad of ["work:w0001", "work:W1", "ref:W0001", "x:y", "pathway:", "work:W0001 ", "resource:R00841234567", "resource:r0084", "ref:W0001@02a", "ref:W0001@0a", "ref:W0001@2c", "ref:W0001@2A", "ref:W0001@3::2", "ref:W0001@1:2:3:4", "work:W000123456", "", "resource:R0001-", "resource:R0001-toolongsuffix", "work:W0001\n"]) {
    await assert.rejects(add(bad), /bad_key/, JSON.stringify(bad));
  }
  await assert.rejects(add("work:W0003", "archived"), /bad_status/);
  await assert.rejects(add("work:W0003", "saved", "x".repeat(501)), /bad_note/);
  await assert.rejects(add("work:W0003", "saved", "bell\u0007"), /bad_note/);
  await assert.rejects(add("work:W0003", "saved", "nul\u0001"), /bad_note/);
  assert.equal((await add("work:W0003", "saved", "x".repeat(500))).created, true);
  assert.equal((await add("work:W0004", "saved", "line one\nline two\tindented")).created, true);
  await assert.rejects(q("select public.learning_settings_save('Mars/Phobos','diaspora','sunday')"), /bad_timezone/);
  await assert.rejects(q("select public.learning_settings_save('','diaspora','sunday')"), /bad_timezone/);
  await assert.rejects(q("select public.learning_settings_save('UTC','moon','sunday')"), /bad_location/);
  await assert.rejects(q("select public.learning_settings_save('UTC','israel','friday')"), /bad_week/);
  await q("select public.learning_settings_save('Asia/Jerusalem','israel','monday')");
  await q("select public.learning_settings_save('America/New_York','diaspora','sunday')");
  assert.deepEqual((await q("select timezone, location, week_starts_on from public.learning_settings"))[0], { timezone: "America/New_York", location: "diaspora", week_starts_on: "sunday" });
  // table constraints repeat the rules, so any other writer is held to them too
  await as(null);
  await assert.rejects(q("insert into public.shelf_items (user_id, item_key, note) values ($1, 'work:W0090', $2)", [A, "x\u0007"]), /check constraint/i);
  await assert.rejects(q("insert into public.shelf_items (user_id, item_key) values ($1, 'work:W0090 ')", [A]), /check constraint/i);
});

test("updates: only status and note change, only on the caller's own item, and the result tells whether it applied", { skip }, async () => {
  await as("authenticated", A);
  const id = (await q("select id from public.shelf_items where item_key = 'work:W0001'"))[0].id;
  assert.equal((await q("select public.learning_shelf_update($1, 'learning', 'שלום') as ok", [id]))[0].ok, true);
  assert.equal((await q("select public.learning_shelf_update($1, null, 'only a note') as ok", [id]))[0].ok, true);
  assert.deepEqual((await q("select status, note from public.shelf_items where id = $1", [id]))[0], { status: "learning", note: "only a note" });
  await assert.rejects(q("select public.learning_shelf_update($1, null, null)", [id]), /bad_request/);
  await assert.rejects(q("select public.learning_shelf_update($1, 'archived', null)", [id]), /bad_status/);
  await assert.rejects(q("select public.learning_shelf_update($1, null, $2)", [id, "x".repeat(501)]), /bad_note/);
  assert.equal((await q("select public.learning_shelf_update('00000000-0000-0000-0000-0000000000f1', 'done', null) as ok"))[0].ok, false, "unknown id");
  await as("authenticated", B);
  assert.equal((await q("select public.learning_shelf_update($1, 'done', 'mine now') as ok", [id]))[0].ok, false, "B cannot change A's item");
  await as("authenticated", A);
  assert.equal((await q("select note from public.shelf_items where id = $1", [id]))[0].note, "only a note");
});

test("isolation: nobody reads, changes, deletes or exports another member's learning data", { skip }, async () => {
  await as("authenticated", B);
  assert.equal(await count("select count(*)::int as n from public.shelf_items where user_id = $1", [A]), 0, "B sees none of A's rows");
  assert.equal((await db.query("delete from public.shelf_items where user_id = $1", [A])).affectedRows, 0);
  assert.equal((await db.query("delete from public.learning_settings where id = $1", [A])).affectedRows, 0);
  const ex = (await q("select public.learning_export() as e"))[0].e;
  assert.ok(ex.items.every((i) => i.item_key !== "ref:W0040@2a"), "B's export has none of A's items");
  assert.equal(ex.settings, null);
  await assert.rejects(q("insert into public.shelf_items (user_id, item_key) values ($1, 'work:W0002')", [A]), /permission denied/i);
  await as("authenticated", A);
  assert.equal(await count("select count(*)::int as n from public.shelf_items"), 9, "A's shelf is untouched");
});

test("signed-out visitors have no access at all", { skip }, async () => {
  await as("anon");
  await assert.rejects(q("select * from public.shelf_items"), /permission denied/i);
  await assert.rejects(q("select * from public.learning_settings"), /permission denied/i);
  await as("authenticated", ""); // a role without a user
  await assert.rejects(add("work:W0003"), /unauthenticated/);
  await assert.rejects(q("select public.learning_export()"), /unauthenticated/);
  await assert.rejects(q("select public.learning_delete_all()"), /unauthenticated/);
});

test("age and suspension: writes are refused; reading, exporting and erasing one's own data are not", { skip }, async () => {
  await as("authenticated", U);
  await assert.rejects(add("work:W0001"), /not_allowed/, "unconfirmed 18+");
  await assert.rejects(q("select public.learning_settings_save('UTC','diaspora','sunday')"), /not_allowed/);
  await as(null);
  await q("insert into public.shelf_items (user_id, item_key) values ($1, 'work:W0009')", [S]);
  await as("authenticated", S);
  await assert.rejects(add("work:W0001"), /not_allowed/, "suspended");
  await assert.rejects(q("select public.learning_shelf_update(id, 'done', null) from public.shelf_items"), /not_allowed/);
  assert.equal(await count("select count(*)::int as n from public.shelf_items"), 1, "still readable");
  assert.equal((await q("select public.learning_export() as e"))[0].e.items.length, 1, "still exportable");
  assert.equal((await q("select public.learning_delete_all() as r"))[0].r.items, 1, "still erasable");
  assert.equal(await count("select count(*)::int as n from public.shelf_items"), 0);
});

test("gate closed after use: members keep read, export and delete (owner rights), and still cannot write", { skip }, async () => {
  await gate(false);
  await as("authenticated", A);
  assert.equal(await count("select count(*)::int as n from public.shelf_items"), 9);
  const ex = (await q("select public.learning_export() as e"))[0].e;
  assert.equal(ex.items.length, 9);
  assert.equal(ex.settings.timezone, "America/New_York");
  assert.deepEqual(Object.keys(ex.items[0]).sort(), ["created_at", "item_key", "kind", "note", "status", "updated_at"]);
  await assert.rejects(add("work:W0050"), /learning_disabled/);
  assert.equal((await db.query("delete from public.shelf_items where item_key = 'work:W0004'")).affectedRows, 1, "direct owner delete still works");
  await gate(true);
});

test("delete-all is atomic: if the second delete fails nothing is deleted; otherwise both go, and it is repeatable", { skip }, async () => {
  await as(null);
  await db.exec(`create function public.__boom() returns trigger language plpgsql as $$ begin raise exception 'injected failure'; end $$;
    create trigger __boom before delete on public.learning_settings for each row execute function public.__boom();`);
  await as("authenticated", A);
  const items = await count("select count(*)::int as n from public.shelf_items");
  assert.ok(items > 0);
  await assert.rejects(q("select public.learning_delete_all()"), /injected failure/);
  assert.equal(await count("select count(*)::int as n from public.shelf_items"), items, "the shelf deletion was rolled back");
  assert.equal(await count("select count(*)::int as n from public.learning_settings"), 1, "settings untouched");
  await as(null);
  await db.exec("drop trigger __boom on public.learning_settings; drop function public.__boom();");
  await as("authenticated", A);
  assert.deepEqual((await q("select public.learning_delete_all() as r"))[0].r, { items, settings: 1 });
  assert.equal(await count("select count(*)::int as n from public.shelf_items"), 0);
  assert.equal(await count("select count(*)::int as n from public.learning_settings"), 0);
  assert.deepEqual((await q("select public.learning_delete_all() as r"))[0].r, { items: 0, settings: 0 }, "repeating is harmless");
  await as("authenticated", B);
  assert.equal(await count("select count(*)::int as n from public.shelf_items"), 500, "B's data is untouched");
});

test("export is one consistent snapshot of the caller's data and fails loudly rather than returning empty", { skip }, async () => {
  await as("authenticated", A);
  const empty = (await q("select public.learning_export() as e"))[0].e;
  assert.deepEqual(empty, { settings: null, items: [] }, "a member with no data gets an explicit empty snapshot");
  await add("work:W0001", "done", "n");
  await q("select public.learning_settings_save('UTC','israel','monday')");
  const e = (await q("select public.learning_export() as e"))[0].e;
  assert.deepEqual(e.settings, { timezone: "UTC", location: "israel", week_starts_on: "monday" });
  assert.equal(e.items.length, 1);
  await as(null);
  await assert.rejects(q("select public.learning_export()"), /unauthenticated/, "no user = an error, not an empty file");
});

test("deleting a member deletes their learning data and nobody else's", { skip }, async () => {
  await as(null);
  assert.ok((await count("select count(*)::int as n from public.shelf_items where user_id = $1", [A])) > 0);
  assert.equal(await count("select count(*)::int as n from public.learning_settings where id = $1", [A]), 1);
  await q("delete from public.profiles where id = $1", [A]);
  assert.equal(await count("select count(*)::int as n from public.shelf_items where user_id = $1", [A]), 0);
  assert.equal(await count("select count(*)::int as n from public.learning_settings where id = $1", [A]), 0);
  assert.equal(await count("select count(*)::int as n from public.shelf_items where user_id = $1", [B]), 500, "B's shelf is untouched");
});

test("no catalogue size is assumed: large and unusual identifiers are accepted by shape; only the gate and cap limit volume", { skip }, async () => {
  await as(null);
  await q("delete from public.shelf_items where user_id = $1", [B]);
  await as("authenticated", B);
  for (const k of ["work:W99999999", "resource:R12345678", "resource:R0001-A", "resource:I99", "ref:W12345@176b", "ref:W0001@150:176:60"]) assert.equal((await add(k)).created, true, k);
});

test("service role keeps full access for support and deletion jobs; authenticated cannot truncate or alter", { skip }, async () => {
  await as("authenticated", B);
  await assert.rejects(q("truncate public.shelf_items"), /permission denied/i);
  await assert.rejects(q("alter table public.shelf_items disable row level security"), /must be owner/i);
  await as("service_role");
  assert.ok((await count("select count(*)::int as n from public.shelf_items")) >= 0);
});
