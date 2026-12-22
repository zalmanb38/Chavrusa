// Run with: RUN_PG_TESTS=1 node --test scripts/test-weekly-seder-agreement-db.mjs
//
// Migration 0079 on a throwaway PostgreSQL with the whole migration chain:
//   * supabase/tests/0079_weekly_seder_agreement.sql BEFORE 0079 (to prove the gap is real and the tests can fail) and after;
//   * two members acting at the same moment, on separate connections;
//   * applying it over existing sedarim, re-running it, and rolling it back.
// Skipped without RUN_PG_TESTS=1 or without local PostgreSQL binaries. Creates and removes its own cluster; never touches Supabase.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const root = "/usr/lib/postgresql";
const ver = existsSync(root) ? readdirSync(root).sort((a, b) => a - b).pop() : null;
const bin = ver ? join(root, ver, "bin") : null;
const have = process.env.RUN_PG_TESTS === "1" && bin && existsSync(join(bin, "initdb"));
const skip = have ? false : "set RUN_PG_TESTS=1 (needs local PostgreSQL) to run the database tests";
const PORT = "5449";
const isRoot = process.getuid?.() === 0;
const MIGRATIONS = join(REPO, "supabase/migrations");
const M79 = join(MIGRATIONS, "0079_weekly_seder_agreement.sql");
const ROLLBACK = join(REPO, "docs/operations/rollbacks/0079-rollback.sql");
const BEHAVIOUR = join(REPO, "supabase/tests/0079_weekly_seder_agreement.sql");
let dir;

const server = (cmd) => isRoot ? execFileSync("su", ["pgtest", "-s", "/bin/bash", "-c", cmd]) : execFileSync("/bin/bash", ["-c", cmd]);
const args = (db) => ["-h", "/tmp", "-p", PORT, "-U", "postgres", "-d", db, "-X", "-q", "-A", "-t"];
const opts = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26 };
const stop = ["-v", "ON_ERROR_STOP=1"];
const sql = (q, db = "t") => execFileSync(join(bin, "psql"), [...args(db), ...stop, "-c", q], opts).trim();
const file = (f, db = "t") => execFileSync(join(bin, "psql"), [...args(db), ...stop, "-f", f], opts);
const behaviour = (db) => {
  try { return { ok: true, out: file(BEHAVIOUR, db) }; } catch (e) { return { ok: false, out: e.stdout + e.stderr }; }
};

const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b";
const CONN = "10000000-0000-0000-0000-0000000000ab", S = "40000000-0000-0000-0000-000000000001";
/** Back to: one agreed weekly seder (Monday 20:00 UTC), nothing open. */
const seed = () => sql(`
  delete from public.connect_requests;
  insert into public.connect_requests (id, requester_id, recipient_id, status) values ('${CONN}', '${A}', '${B}', 'accepted');
  insert into public.recurring_sedarim (id, connect_request_id, created_by, zone, weekday, start_local, minutes, starts_on)
  values ('${S}', '${CONN}', '${B}', 'UTC', 1, '20:00', 60, current_date);`);
const save = (at) => `select 'did:' || public.recurring_seder_save('${CONN}', 'UTC', 2, '${at}', 60, (now() at time zone 'UTC')::date);`;
const answer = (id, ok) => `select 'did:' || coalesce(public.recurring_seder_answer('${id}', ${ok})::text, '');`;
const finish = `select 'did:' || coalesce(public.recurring_seder_end('${S}')::text, '');`;
const agreed = () => sql(`select coalesce((select to_char(start_local, 'HH24:MI') from public.recurring_sedarim where ends_on is null), 'none')`);
const open = () => sql(`select coalesce(string_agg(to_char(start_local, 'HH24:MI'), ','), '') from public.recurring_seder_suggestions`);

/** A member's own connection, held open so two can overlap. */
function member(uid) {
  const p = spawn(join(bin, "psql"), args("t"), { stdio: ["pipe", "pipe", "pipe"] });
  let buf = "", n = 0, gone = false;
  p.on("close", () => (gone = true)); p.stdin.on("error", () => {});
  p.stdout.on("data", (d) => (buf += d)); p.stderr.on("data", (d) => (buf += d));
  const send = (q) => {
    const mark = `--mark${++n}--`, from = buf.length;
    p.stdin.write(`${q}\n\\echo ${mark}\n`);
    return new Promise((res) => {
      const t = setInterval(() => { const i = buf.indexOf(mark, from); if (i >= 0 || gone) { clearInterval(t); res(buf.slice(from, i >= 0 ? i : undefined).trim()); } }, 5);
    });
  };
  const as = uid === "owner" ? "" : `set local role authenticated; set local "request.jwt.claim.sub" = '${uid}'; set local "request.jwt.claim.role" = 'authenticated';`;
  return { send, pid: () => send("select pg_backend_pid();"), begin: () => send(`begin; ${as}`), commit: () => send("commit;"), end: () => p.stdin.end() };
}
const waitBlocked = async (pid) => {
  for (let i = 0; i < 200; i++) {
    if (sql(`select count(*) from pg_stat_activity where pid = ${pid} and wait_event_type = 'Lock'`) === "1") return;
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.fail("the second member was expected to wait for the first");
};
/** `first` runs and stays open; `second` starts and must wait; then first commits. Returns both outputs. */
async function overlap([u1, q1], [u2, q2]) {
  const one = member(u1), two = member(u2);
  try {
    const pid = await two.pid();
    await one.begin(); await two.begin();
    const o1 = await one.send(q1);
    const pending = two.send(q2);
    await waitBlocked(pid);
    await one.commit();
    const o2 = await pending;
    await two.commit();
    return [o1, o2];
  } finally { one.end(); two.end(); }
}
/** B suggests 21:00; returns the suggestion's id. */
async function suggested() {
  seed();
  const b = member(B); await b.begin();
  const id = (await b.send(save("21:00"))).replace("did:", "");
  await b.commit(); b.end();
  assert.match(id, /^[0-9a-f-]{36}$/);
  return id;
}

before(() => {
  if (skip) return;
  dir = isRoot ? "/var/tmp/pgt-weekly-seder" : mkdtempSync(join(tmpdir(), "pgt-"));
  if (isRoot) {
    try { execFileSync("id", ["pgtest"], { stdio: "ignore" }); } catch { execFileSync("useradd", ["-M", "pgtest"]); }
    execFileSync("rm", ["-rf", dir]); execFileSync("mkdir", ["-p", dir]); execFileSync("chown", ["pgtest", dir]);
  }
  server(`${bin}/initdb -D ${dir}/d -U postgres --auth=trust >/dev/null`);
  server(`${bin}/pg_ctl -D ${dir}/d -o "-k /tmp -p ${PORT} -c listen_addresses=" -l ${dir}/log -w start >/dev/null`);
  sql("create database t", "postgres");
  sql("alter database t set search_path to public, extensions", "postgres");
  file(join(REPO, "scripts/pg-chain/shim.sql"));
  for (const f of readdirSync(MIGRATIONS).sort()) if (f.endsWith(".sql") && Number(f.slice(0, 4)) < 79) file(join(MIGRATIONS, f));
  sql("create database old template t", "postgres");
  sql("create database new template t", "postgres");
  for (const db of ["old", "new"]) sql(`alter database ${db} set search_path to public, extensions`, "postgres");
});
after(() => { if (!skip) server(`${bin}/pg_ctl -D ${dir}/d -m immediate stop >/dev/null; rm -rf ${dir}/d`); });

test("before 0079 the gap is real, and everything either member may do alone passes", { skip }, () => {
  const { ok, out } = behaviour("old");
  assert.equal(ok, false);
  const failed = out.split("\n").filter((l) => l.startsWith("FAIL"));
  assert.equal(failed.length, 11, failed.join("\n"));
  assert.ok(failed.every((l) => l.startsWith("FAIL|ATTACK")), failed.join("\n"));
});

test("after 0079 nothing agreed changes without the other member", { skip }, () => {
  file(M79, "new");
  const { ok, out } = behaviour("new");
  assert.ok(ok, out.split("\n").filter((l) => !l.startsWith("PASS")).join("\n"));
  assert.match(out, /^\d+\|0$/m);
});

test("0079 applies over existing sedarim without changing one, and re-runs cleanly", { skip }, () => {
  sql(`insert into auth.users (id, email, raw_user_meta_data) select x::uuid, right(x, 1) || '@example.invalid', '{"age_confirmed": true}' from unnest(array['${A}','${B}']) x;
       update public.profiles set name = 'Member ' || right(id::text, 1), topics = '{chumash}';`);
  seed();
  sql(`insert into public.recurring_seder_exceptions values ('${S}', current_date + 7, 'skip', null), ('${S}', current_date + 14, 'move', now() + interval '14 days')`);
  const snap = () => sql(`select md5((select string_agg(s::text, ',') from public.recurring_sedarim s) || (select string_agg(e::text, ',' order by local_date) from public.recurring_seder_exceptions e))`);
  sql("create table public._old as select proname, prosrc from pg_proc where proname like 'recurring_seder_%'");
  const was = snap();
  file(M79); file(M79);
  assert.equal(snap(), was);
  assert.equal(sql(`select count(*) from pg_proc p where p.proname in ('seder_lock','seder_active') and has_function_privilege('authenticated', p.oid, 'execute')`), "0");
  assert.equal(sql(`select count(*) from pg_proc p where p.proname like 'recurring_seder_%' and has_function_privilege('anon', p.oid, 'execute')`), "0");
});

test("at once: accepting while the other withdraws it: nothing changes", { skip }, async () => {
  const id = await suggested();
  const [o1, o2] = await overlap([B, answer(id, false)], [A, answer(id, true)]);
  assert.match(o1, /did:/); assert.match(o2, /not_found/);
  assert.deepEqual([agreed(), open()], ["20:00", ""]);
});

test("at once: accepting while the other changes the suggestion: the unseen time is not agreed", { skip }, async () => {
  const id = await suggested();
  const [o1, o2] = await overlap([B, save("05:00")], [A, answer(id, true)]);
  assert.match(o1, /did:/); assert.match(o2, /not_found/);
  assert.deepEqual([agreed(), open()], ["20:00", "05:00"]);
});

test("at once: accepting while the other ends the seder: it stays ended", { skip }, async () => {
  const id = await suggested();
  const [, o2] = await overlap([B, finish], [A, answer(id, true)]);
  assert.match(o2, /not_found/);
  assert.deepEqual([agreed(), open()], ["none", ""]);
});

test("at once: ending while the other accepts: accepted, then ended", { skip }, async () => {
  const id = await suggested();
  const [o1, o2] = await overlap([A, answer(id, true)], [B, finish]);
  assert.doesNotMatch(o1 + o2, /ERROR/);
  assert.deepEqual([agreed(), open()], ["none", ""]);
});

test("at once: both suggest a weekly time: one stays open, nothing is agreed", { skip }, async () => {
  seed();
  const [o1, o2] = await overlap([A, save("21:00")], [B, save("22:00")]);
  assert.doesNotMatch(o1 + o2, /ERROR/);
  assert.deepEqual([agreed(), open()], ["20:00", "22:00"]);
});

test("at once, no stops: accepting against removing the connection 30 times never deadlocks", { skip }, async () => {
  for (let i = 0; i < 30; i++) {
    const id = await suggested();
    const one = member(A), two = member("owner");
    await one.begin(); await two.begin();
    const out = await Promise.all([one.send(answer(id, true) + " commit;"), two.send(`delete from public.connect_requests where id = '${CONN}'; commit;`)]);
    one.end(); two.end();
    assert.doesNotMatch(out.join(), /deadlock/);
    assert.equal(sql("select (select count(*) from public.recurring_sedarim) + (select count(*) from public.recurring_seder_suggestions)"), "0");
  }
});

test("at once, no stops: skipping or accepting against the other's account deletion 30 times never deadlocks", { skip }, async () => {
  for (let i = 0; i < 30; i++) {
    const id = await suggested();
    const one = member(A), two = member("owner");
    await one.begin(); await two.begin();
    const act = i % 2 ? answer(id, true) : `select public.recurring_seder_exception('${S}', (select d::date from generate_series(current_date + 1, current_date + 7, '1 day') d where extract(dow from d) = 1), 'skip');`;
    // The profile goes first, then the rows that hang on it: what deleting an account does. Rolled back, so B is there next time.
    const out = await Promise.all([one.send(act + " commit;"), two.send(`delete from public.profiles where id = '${B}'; rollback;`)]);
    one.end(); two.end();
    assert.doesNotMatch(out.join(), /deadlock/);
  }
});

test("every zone the database accepts is one the page can show", { skip }, () => {
  const names = sql(`select string_agg(name, ',') from pg_timezone_names where name !~ '^(posix|right)/' and name not in ('localtime', 'posixrules', 'Factory')`).split(",");
  assert.ok(names.length > 400);
  assert.deepEqual(names.filter((timeZone) => { try { new Intl.DateTimeFormat("en", { timeZone }); return false; } catch { return true; } }), []);
});

test("the rollback restores 0063's functions exactly, keeps what was agreed, and 0079 can be applied again", { skip }, async () => {
  await suggested();
  sql(`insert into public.recurring_seder_exceptions values ('${S}', current_date + 7, 'skip', now() + interval '8 days')`);
  file(ROLLBACK);
  assert.equal(sql("select count(*) from public._old o full join (select proname, prosrc from pg_proc where proname like 'recurring_seder_%') p using (proname) where o.prosrc is distinct from p.prosrc"), "0");
  assert.equal(sql("select to_regclass('public.recurring_seder_suggestions') is null"), "t");
  assert.deepEqual([agreed(), sql("select kind || coalesce(moved_start_at::text, '') from public.recurring_seder_exceptions")], ["20:00", "skip"]);
  file(M79);
  assert.equal(agreed(), "20:00");
});
