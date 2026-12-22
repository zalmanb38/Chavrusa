// Run with: RUN_PG_TESTS=1 [POSTGREST_BIN=/path/to/postgrest] node --test scripts/test-session-agreement-db.mjs
//
// Migration 0075 on a throwaway PostgreSQL with the whole migration chain:
//   * supabase/tests/0075_session_agreement.sql BEFORE 0075 (to prove the defect is real and the tests can fail) and after;
//   * two members acting at the same moment, on separate connections, in both orders;
//   * applying it over existing sessions, re-running it, and rolling it back;
//   * with POSTGREST_BIN: the same attacks and the site's own code (src/lib/session-actions.ts) through the real API layer.
// Skipped without RUN_PG_TESTS=1 or without local PostgreSQL binaries. Creates and removes its own cluster; never touches Supabase.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { loadTsx } from "./component-harness.mjs";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const root = "/usr/lib/postgresql";
const ver = existsSync(root) ? readdirSync(root).sort((a, b) => a - b).pop() : null;
const bin = ver ? join(root, ver, "bin") : null;
const have = process.env.RUN_PG_TESTS === "1" && bin && existsSync(join(bin, "initdb"));
const skip = have ? false : "set RUN_PG_TESTS=1 (needs local PostgreSQL) to run the database tests";
const restBin = process.env.POSTGREST_BIN;
const skipApi = skip || (restBin && existsSync(restBin) ? false : "set POSTGREST_BIN to run the API tests");
const PORT = "5447", REST_PORT = "3447";
const isRoot = process.getuid?.() === 0;
const MIGRATIONS = join(REPO, "supabase/migrations");
const M75 = join(MIGRATIONS, "0075_confirmed_session_agreement.sql");
const ROLLBACK = join(REPO, "docs/operations/rollbacks/0075-rollback.sql");
const BEHAVIOUR = join(REPO, "supabase/tests/0075_session_agreement.sql");
let dir;

const server = (cmd) => isRoot ? execFileSync("su", ["pgtest", "-s", "/bin/bash", "-c", cmd]) : execFileSync("/bin/bash", ["-c", cmd]);
const args = (db) => ["-h", "/tmp", "-p", PORT, "-U", "postgres", "-d", db, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
const opts = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26 };
const sql = (q, db = "t") => execFileSync(join(bin, "psql"), [...args(db), "-c", q], opts).trim();
const file = (f, db = "t") => execFileSync(join(bin, "psql"), [...args(db), "-f", f], opts);

const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b", C = "00000000-0000-0000-0000-00000000000c";
const CONN = "10000000-0000-0000-0000-0000000000ab";
const S1 = "20000000-0000-0000-0000-000000000001", S2 = "20000000-0000-0000-0000-000000000002";
const R1 = "30000000-0000-0000-0000-000000000001", R2 = "30000000-0000-0000-0000-000000000002";

const buildChain = (db, upTo) => {
  sql(`create database ${db}`, "postgres");
  sql(`alter database ${db} set search_path to public, extensions`, "postgres");
  file(join(REPO, "scripts/pg-chain/shim.sql"), db);
  for (const f of readdirSync(MIGRATIONS).sort()) if (f.endsWith(".sql") && Number(f.slice(0, 4)) <= upTo) file(join(MIGRATIONS, f), db);
};
const behaviour = (db) => {
  try { return { ok: true, out: file(BEHAVIOUR, db) }; } catch (e) { return { ok: false, out: e.stdout + e.stderr }; }
};
/** Puts the pair back to: S1 confirmed (B proposed it), S2 proposed by B, nothing else. */
const seed = (db = "t") => sql(`
  delete from public.connect_requests;
  insert into public.connect_requests (id, requester_id, recipient_id, status) values ('${CONN}', '${A}', '${B}', 'accepted');
  insert into public.study_sessions (id, connect_request_id, proposed_by, status, scheduled_at, note) values
    ('${S1}', '${CONN}', '${B}', 'confirmed', '2090-01-03 20:00+00', 'Perek 3'),
    ('${S2}', '${CONN}', '${B}', 'proposed', '2090-01-05 20:00+00', '');`, db);
const seedMove = (by = A) => { seed(); sql(`insert into public.study_sessions (id, connect_request_id, proposed_by, scheduled_at, replaces_session_id) values ('${R1}', '${CONN}', '${by}', '2090-02-01 20:00+00', '${S1}')`); };
const status = (id) => sql(`select status from public.study_sessions where id = '${id}'`);

/** A member's own connection, held open so two can overlap. */
function member(uid) {
  const p = spawn(join(bin, "psql"), [...args("t").filter((a) => a !== "ON_ERROR_STOP=1" && a !== "-v")], { stdio: ["pipe", "pipe", "pipe"] });
  let buf = "", n = 0, gone = false;
  p.on("close", () => (gone = true)); p.stdin.on("error", () => {});
  p.stdout.on("data", (d) => (buf += d)); p.stderr.on("data", (d) => (buf += d));
  const send = (q) => {
    const mark = `--mark${++n}--`, from = buf.length;
    p.stdin.write(`${q}\n\\echo ${mark}\n`);
    const done = new Promise((res) => {
      const t = setInterval(() => { const i = buf.indexOf(mark, from); if (i >= 0 || gone) { clearInterval(t); res(buf.slice(from, i >= 0 ? i : undefined).trim()); } }, 5);
    });
    return done;
  };
  return {
    pid: () => send("select pg_backend_pid();"),
    begin: () => send(`begin; set local role authenticated; set local "request.jwt.claim.sub" = '${uid}'; set local "request.jwt.claim.role" = 'authenticated';`),
    send, commit: () => send("commit;"), end: () => p.stdin.end(),
  };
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
const setStatus = (id, s) => `update public.study_sessions set status = '${s}' where id = '${id}' returning 'did:' || status;`;
const ask = (by, id, at) => `insert into public.study_sessions (id, connect_request_id, proposed_by, scheduled_at, replaces_session_id) values ('${id}', '${CONN}', '${by}', '${at}', '${S1}') returning 'did:asked';`;

before(() => {
  if (skip) return;
  dir = isRoot ? "/var/tmp/pgt-session-agreement" : mkdtempSync(join(tmpdir(), "pgt-"));
  if (isRoot) {
    try { execFileSync("id", ["pgtest"], { stdio: "ignore" }); } catch { execFileSync("useradd", ["-M", "pgtest"]); }
    execFileSync("rm", ["-rf", dir]); execFileSync("mkdir", ["-p", dir]); execFileSync("chown", ["pgtest", dir]);
  }
  server(`${bin}/initdb -D ${dir}/d -U postgres --auth=trust >/dev/null`);
  server(`${bin}/pg_ctl -D ${dir}/d -o "-k /tmp -p ${PORT} -c listen_addresses=127.0.0.1" -l ${dir}/log -w start >/dev/null`);
  buildChain("t", 74);
  sql("create database behaviour template t", "postgres");
});
after(() => { if (!skip) server(`${bin}/pg_ctl -D ${dir}/d -m immediate stop >/dev/null; rm -rf ${dir}/d`); });

test("before 0075 the defect is real, and everything the site does today passes", { skip }, () => {
  const { ok, out } = behaviour("behaviour");
  assert.equal(ok, false);
  const failed = out.split("\n").filter((l) => l.startsWith("FAIL"));
  assert.equal(failed.length, 16, failed.join("\n"));
  assert.ok(failed.every((l) => l.startsWith("FAIL|ATTACK")), failed.join("\n"));
});

test("0075 applies over existing sessions without changing one, and re-runs cleanly", { skip }, () => {
  sql(`insert into auth.users (id, email, raw_user_meta_data) select x::uuid, right(x, 1) || '@example.invalid', '{"age_confirmed": true}' from unnest(array['${A}','${B}','${C}']) x;
       update public.profiles set name = 'Member ' || right(id::text, 1), topics = '{chumash}';`);
  seed();
  const snap = () => sql(`select md5(string_agg(concat_ws('|', id, connect_request_id, proposed_by, scheduled_at, status, note, created_at, updated_at), ',' order by id)) from public.study_sessions`);
  sql("create table public._old as select prosrc from pg_proc where proname = 'guard_study_session_update'");
  const unchanged = snap();
  file(M75); file(M75);
  assert.equal(snap(), unchanged);
  // None of the new functions can be called directly by a member.
  assert.equal(sql(`select count(*) from pg_proc p, unnest(array['anon','authenticated']) r where p.proname in ('guard_study_session_update','guard_study_session_move','settle_study_session_move') and has_function_privilege(r, p.oid, 'execute')`), "0");
  assert.equal(sql(`select count(*) from pg_proc where proname in ('guard_study_session_move','settle_study_session_move','guard_study_session_update') and prosecdef`), "0");
});

test("after 0075 every attack is refused and every legitimate step works", { skip }, () => {
  sql("drop database behaviour", "postgres");
  buildChain("behaviour", 75);
  const { ok, out } = behaviour("behaviour");
  assert.ok(ok, out);
  assert.match(out, /^\d+\|0$/m);
});

test("at once: agreeing to a move while the other cancels the original (cancel first): it stays cancelled", { skip }, async () => {
  seedMove();
  const [o1, o2] = await overlap([A, setStatus(S1, "cancelled")], [B, setStatus(R1, "confirmed")]);
  assert.match(o1, /did:cancelled/);
  // The cancellation had already withdrawn the suggestion by the time B's answer was looked at.
  assert.match(o2, /ERROR/);
  assert.deepEqual([status(S1), status(R1)], ["cancelled", "cancelled"]);
});

test("at once: agreeing to a move while the other cancels the original (agree first): one confirmed session, no deadlock", { skip }, async () => {
  seedMove();
  const [o1, o2] = await overlap([B, setStatus(R1, "confirmed")], [A, setStatus(S1, "cancelled")]);
  assert.match(o1, /did:confirmed/);
  assert.doesNotMatch(o2, /ERROR/);
  assert.deepEqual([status(S1), status(R1)], ["cancelled", "confirmed"]);
});

test("at once, no stops: agree against cancel 40 times never deadlocks or leaves a half-made change", { skip }, async () => {
  for (let i = 0; i < 40; i++) {
    seedMove();
    const one = member(A), two = member(B);
    await one.begin(); await two.begin();
    const [o1, o2] = await Promise.all([one.send(setStatus(S1, "cancelled") + " commit;"), two.send(setStatus(R1, "confirmed") + " commit;")]);
    one.end(); two.end();
    assert.doesNotMatch(o1 + o2, /deadlock/);
    const got = `${status(S1)} ${status(R1)}`;
    // Cancelled first: nothing confirmed (the suggestion may be left open if it was mid-answer, but can never be confirmed).
    assert.ok(["cancelled confirmed", "cancelled cancelled", "cancelled proposed"].includes(got), got);
    if (got === "cancelled proposed") {
      const again = member(B); await again.begin();
      assert.match(await again.send(setStatus(R1, "confirmed")), /no longer confirmed/); again.end();
    }
  }
});

test("at once: both suggest a different time; one is kept, the other told so, the original untouched", { skip }, async () => {
  seed();
  const [o1, o2] = await overlap([A, ask(A, R1, "2090-02-01 20:00+00")], [B, ask(B, R2, "2090-02-02 20:00+00")]);
  assert.match(o1, /did:asked/);
  assert.match(o2, /study_sessions_one_open_move/);
  assert.equal(status(S1), "confirmed");
  assert.equal(sql(`select count(*) from public.study_sessions where replaces_session_id = '${S1}'`), "1");
});

test("at once: suggesting a different time while the other cancels: the cancellation wins", { skip }, async () => {
  seed();
  const [, o2] = await overlap([B, setStatus(S1, "cancelled")], [A, ask(A, R1, "2090-02-01 20:00+00")]);
  assert.match(o2, /Only an upcoming confirmed session/);
  seed();
  await overlap([A, ask(A, R1, "2090-02-01 20:00+00")], [B, setStatus(S1, "cancelled")]);
  assert.deepEqual([status(S1), status(R1)], ["cancelled", "cancelled"]);
});

test("at once: the proposer withdraws while the other confirms: withdrawn stays withdrawn", { skip }, async () => {
  seed();
  const [, o2] = await overlap([B, setStatus(S2, "cancelled")], [A, setStatus(S2, "confirmed")]);
  assert.match(o2, /ERROR/);
  assert.equal(status(S2), "cancelled");
});

test("at once: both confirm the same move (two tabs): swapped once", { skip }, async () => {
  seedMove();
  const [o1, o2] = await overlap([B, setStatus(R1, "confirmed")], [B, setStatus(R1, "confirmed")]);
  assert.match(o1, /did:confirmed/); assert.match(o2, /did:confirmed/);
  assert.deepEqual([status(S1), status(R1)], ["cancelled", "confirmed"]);
});

// ─── through the real API ───────────────────────────────────────────────
const SECRET = "local-throwaway-secret-0123456789abcdef-xyz";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (sub) => { const h = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", exp: 4102444800 })}`; return `${h}.${createHmac("sha256", SECRET).update(h).digest("base64url")}`; };
const as = (uid) => createRequire(import.meta.url)("@supabase/supabase-js").createClient(`http://127.0.0.1:${REST_PORT}`, "x", {
  auth: { persistSession: false },
  global: { fetch: (u, i) => { const h = new Headers(i.headers); if (uid) h.set("Authorization", `Bearer ${token(uid)}`); else h.delete("Authorization"); return fetch(String(u).replace("/rest/v1", ""), { ...i, headers: h }); } },
});

test("the site's own code against the real API", { skip: skipApi }, async (t) => {
  // PostgREST passes the signed-in member in one setting; Supabase's auth.uid() reads it there too.
  sql(`create or replace function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
       alter role authenticator login; grant anon, authenticated, service_role to authenticator; grant usage on schema public, extensions to anon, authenticated;`);
  const conf = join(tmpdir(), "session-agreement-postgrest.conf");
  writeFileSync(conf, `db-uri = "postgres://authenticator@127.0.0.1:${PORT}/t"\ndb-schemas = "public"\ndb-extra-search-path = "public, extensions"\ndb-anon-role = "anon"\njwt-secret = "${SECRET}"\nserver-host = "127.0.0.1"\nserver-port = ${REST_PORT}\nlog-level = "crit"\n`);
  const p = spawn(restBin, [conf], { stdio: "ignore" });
  const { updateSession, proposeSession, rereadConfig } = loadTsx("lib/session-actions.ts", {});
  rereadConfig.delayMs = 0;
  const read = async (uid, id) => (await as(uid).from("study_sessions").select("*").eq("id", id).maybeSingle()).data;
  const patch = (uid, id, body) => as(uid).from("study_sessions").update(body).eq("id", id).select("id");
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${REST_PORT}/`)).status < 500) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 50)); }

    await t.test("direct calls that would move a session alone are refused with 403", async () => {
      seed();
      for (const [who, id, body] of [
        [A, S1, { scheduled_at: "2090-02-01T20:00:00Z" }],
        [B, S1, { scheduled_at: "2090-02-01T20:00:00Z" }],
        [A, S1, { status: "proposed", scheduled_at: "2090-02-01T20:00:00Z" }],
        [A, S1, { status: "proposed", scheduled_at: "2090-02-01T20:00:00Z", proposed_by: A }],
        [A, S2, { scheduled_at: "2090-02-01T20:00:00Z" }],
      ]) { const r = await patch(who, id, body); assert.equal(r.status, 403, JSON.stringify(body)); assert.equal(r.error.code, "42501"); }
      const up = await as(A).from("study_sessions").upsert({ id: S1, connect_request_id: CONN, proposed_by: A, scheduled_at: "2090-02-01T20:00:00Z" });
      assert.equal(up.status, 403);
      assert.deepEqual((await patch(C, S1, { status: "cancelled" })).data, []);
      assert.ok((await patch(null, S1, { status: "cancelled" })).data?.length !== 1);
      const row = await read(A, S1);
      assert.equal(row.status, "confirmed"); assert.equal(Date.parse(row.scheduled_at), Date.parse("2090-01-03T20:00:00Z"));
    });

    await t.test("confirm, counter and cancel as deployed today", async () => {
      seed();
      assert.equal(await updateSession(as(A), await read(A, S2), A, "counter", { scheduled_at: "2090-02-01T20:00:00Z", proposed_by: A, status: "proposed" }), "ok");
      assert.equal(await updateSession(as(B), await read(B, S2), B, "confirm", { status: "confirmed" }), "ok");
      seed();
      assert.equal(await updateSession(as(B), await read(B, S2), B, "cancel", { status: "cancelled" }), "ok");
    });

    await t.test("suggest a different time for a confirmed session, decline, ask again, agree", async () => {
      seed();
      const move = (uid, iso) => proposeSession(as(uid), { connectRequestId: CONN, currentUserId: uid, iso, note: "", replacesSessionId: S1 });
      const first = await move(A, "2090-02-01T20:00:00.000Z");
      assert.equal(first.outcome, "ok");
      assert.equal((await move(A, "2090-02-01T20:00:00.000Z")).outcome, "recovered", "a double click finds the saved one");
      assert.equal((await move(B, "2090-02-02T20:00:00.000Z")).outcome, "stale", "the other side already has one to answer");
      assert.equal(await updateSession(as(B), await read(B, first.id), B, "cancel", { status: "cancelled" }), "ok");
      assert.equal((await read(A, S1)).status, "confirmed");
      const second = await move(A, "2090-02-01T20:00:00.000Z");
      assert.equal(await updateSession(as(B), await read(B, second.id), B, "confirm", { status: "confirmed" }), "ok");
      assert.deepEqual([(await read(A, S1)).status, (await read(A, second.id)).status], ["cancelled", "confirmed"]);
      assert.equal((await move(A, "2090-03-01T20:00:00.000Z")).outcome, "stale", "S1 is no longer confirmed");
    });
  } finally { p.kill(); }
});

// Last: it takes 0075 away again.
test("rollback restores 0025's rule exactly, loses no session, and 0075 can be applied again", { skip }, () => {
  seedMove();
  const rows = () => sql("select string_agg(id || status || scheduled_at, ',' order by id) from public.study_sessions");
  const was = rows();
  file(ROLLBACK);
  assert.equal(rows(), was);
  assert.equal(sql("select count(*) from public._old o join pg_proc p on p.prosrc = o.prosrc and p.proname = 'guard_study_session_update'"), "1");
  assert.equal(sql("select count(*) from information_schema.columns where table_name = 'study_sessions' and column_name = 'replaces_session_id'"), "0");
  assert.equal(sql("select string_agg(tgname, ',' order by tgname) from pg_trigger where tgrelid = 'public.study_sessions'::regclass and not tgisinternal"), "study_sessions_guard_update,study_sessions_set_updated_at");
  file(M75);
  assert.ok(readFileSync(M75, "utf8").includes("0075"));
});
