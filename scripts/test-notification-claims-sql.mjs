// Run with node --test scripts/test-notification-claims-sql.mjs
// Real-Postgres tests of the PROPOSED claim and report-limit SQL
// (supabase/migrations/0054-0056) with synthetic data in a throwaway cluster:
// concurrent workers, interrupted sends, future/stale timestamps, RLS.
// Run with RUN_PG_TESTS=1; skipped otherwise or when no PostgreSQL binaries exist. Never touches Supabase.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const root = "/usr/lib/postgresql";
const ver = existsSync(root) ? readdirSync(root).sort().pop() : null;
const bin = ver ? join(root, ver, "bin") : null;
// Opt-in (RUN_PG_TESTS=1): needs local PostgreSQL binaries and a free port, so
// it is not part of the default CI run.
const have = process.env.RUN_PG_TESTS === "1" && bin && existsSync(join(bin, "initdb"));
const isRoot = process.getuid?.() === 0;
const PORT = "5441";
let dir, owner;

const sh = (cmd) => isRoot
  ? execFileSync("su", ["pgtest", "-s", "/bin/bash", "-c", cmd], { encoding: "utf8" })
  : execFileSync("/bin/bash", ["-c", cmd], { encoding: "utf8" });
const psql = (sql, db = "t") => sh(`${bin}/psql -h /tmp -p ${PORT} -U pg -d ${db} -v ON_ERROR_STOP=1 -qAt -c "${sql.replace(/"/g, '\\"')}"`).trim();
const psqlFile = (f, db = "t") => sh(`${bin}/psql -h /tmp -p ${PORT} -U pg -d ${db} -v ON_ERROR_STOP=1 -q -f ${f}`);
const psqlAsync = (sql) => new Promise((res) => {
  const args = ["-h", "/tmp", "-p", PORT, "-U", "pg", "-d", "t", "-qAt", "-c", sql];
  const p = isRoot
    ? spawn("su", ["pgtest", "-s", "/bin/bash", "-c", `${bin}/psql ${args.map((a) => `'${a.replace(/'/g, "'\\''")}'`).join(" ")}`])
    : spawn(`${bin}/psql`, args);
  let out = "", err = "";
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
  p.on("close", () => res({ out: out.trim(), err: err.trim() }));
});

before(() => {
  if (!have) return;
  dir = isRoot ? "/var/tmp/pgt-claims" : mkdtempSync(join(tmpdir(), "pgt-"));
  if (isRoot) { sh(`rm -rf ${dir}`).toString(); execFileSync("mkdir", ["-p", dir]); execFileSync("chown", ["pgtest", dir]); }
  sh(`${bin}/initdb -D ${dir}/d -U pg --auth=trust >/dev/null`);
  sh(`${bin}/pg_ctl -D ${dir}/d -o "-k /tmp -p ${PORT} -c listen_addresses= -c max_connections=200" -l ${dir}/log -w start >/dev/null`);
  psql("create database t", "postgres");
  const shim = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function public.is_admin() returns boolean language sql stable as $$ select auth.uid() = '99999999-9999-9999-9999-999999999999'::uuid $$;
    grant execute on function public.is_admin() to authenticated;
    create table public.connect_requests (id uuid primary key default gen_random_uuid(), requester_id uuid not null, recipient_id uuid not null);
    create table public.reports (id uuid primary key default gen_random_uuid(), reporter_id uuid not null, reported_id uuid not null,
      reason text not null, created_at timestamptz not null default now(),
      connect_request_id uuid references public.connect_requests(id) on delete set null,
      status text not null default 'open' check (status in ('open','dismissed')),
      reviewed_by uuid, reviewed_at timestamptz, check (reporter_id <> reported_id));
    alter table public.reports enable row level security;
    grant usage on schema public, auth to authenticated, service_role;
    -- mimic Supabase's default table-wide grants that production shows\n    grant all on public.reports to anon, authenticated, service_role;\n    grant select on public.connect_requests to service_role;
    create policy ins on public.reports for insert to authenticated with check (auth.uid() = reporter_id);
    create table public.admin_actions (id uuid primary key default gen_random_uuid(), admin_id uuid, action text not null, target_id uuid, target_label text not null default '', detail text not null default '', created_at timestamptz not null default now());
    alter table public.connect_requests add column if not exists status text not null default 'pending';
    grant select, insert on public.admin_actions to service_role;
  `;
  execFileSync("/bin/bash", ["-c", `cat > ${dir}/shim.sql <<'EOS'\n${shim}\nEOS`]);
  if (isRoot) execFileSync("chmod", ["-R", "a+rX", dir]);
  psqlFile(`${dir}/shim.sql`);
  for (const f of ["0054_notification_claims.sql", "0055_report_hardening.sql", "0056_report_review_controls.sql"]) {
    execFileSync("cp", [new URL(`../supabase/migrations/${f}`, import.meta.url).pathname, `${dir}/${f}`]);
    if (isRoot) execFileSync("chmod", ["a+r", `${dir}/${f}`]);
    psqlFile(`${dir}/${f}`);
  }
});
after(() => {
  if (!have || !dir) return;
  try { sh(`${bin}/pg_ctl -D ${dir}/d -m immediate stop >/dev/null`); } catch {}
  if (!isRoot) rmSync(dir, { recursive: true, force: true });
});

const T = { skip: have ? false : "no local PostgreSQL" };
const claim = (key, kind, written, extra = "") =>
  `select outcome || '|' || coalesce(token::text, '') from public.claim_notification('${key}', '${kind}', ${written}${extra})`;
const outcome = (sql) => psql(sql).split("|")[0];
const tokenOf = (sql) => psql(sql).split("|")[1];
const finish = (key, token, status, detail = "null") => psql(`select public.finish_notification('${key}', '${token}', '${status}', ${detail})`);
const statusOf = (key) => psql(`select status from public.notification_claims where key = '${key}'`);
const stale = (key, interval = "5 minutes") => psql(`update public.notification_claims set claimed_at = now() - interval '${interval}' where key = '${key}'`);
const RETRY = ", interval '10 minutes', interval '2 minutes', true, 3";

test("20 concurrent workers claim the same notification: exactly one wins, with a token", T, async () => {
  const sql = claim("connect_request:A:1", "connect_request", "now()");
  const results = await Promise.all(Array.from({ length: 20 }, () => psqlAsync(sql)));
  const outs = results.map((r) => r.out.split("|"));
  const winners = outs.filter((o) => o[0] === "claimed");
  assert.equal(winners.length, 1, JSON.stringify(results));
  assert.match(winners[0][1], /^[0-9a-f-]{36}$/);
  assert.equal(outs.filter((o) => o[0] === "duplicate").length, 19);
});

test("a future-dated or stale event never qualifies as fresh", T, () => {
  assert.equal(outcome(claim("k:future", "x", "now() + interval '1 minute'")), "stale");
  assert.equal(outcome(claim("k:old", "x", "now() - interval '11 minutes'")), "stale");
  assert.equal(outcome(claim("k:null", "x", "null")), "stale");
  assert.equal(psql("select count(*) from public.notification_claims where key in ('k:future','k:old','k:null')"), "0");
});

test("interrupted member send: never resent, becomes unknown, appears in the review queue", T, () => {
  assert.equal(outcome(claim("m:1", "connect_request", "now()")), "claimed");
  assert.equal(outcome(claim("m:1", "connect_request", "now()")), "duplicate", "still in progress");
  stale("m:1");
  assert.equal(outcome(claim("m:1", "connect_request", "now()")), "duplicate", "stale claim is not retaken");
  assert.equal(statusOf("m:1"), "unknown");
  assert.equal(psql("select count(*) from public.notification_review_queue where key = 'm:1'"), "1");
});

test("attempt tokens: a replaced worker cannot finish or release the newer claim", T, () => {
  const a = tokenOf(claim("t:1", "report_alert", "now()", RETRY));
  stale("t:1");
  const b = tokenOf(claim("t:1", "report_alert", "now()", RETRY));
  assert.notEqual(a, b);
  assert.equal(finish("t:1", a, "sent"), "f", "old token cannot finish");
  assert.equal(finish("t:1", a, "released"), "f", "old token cannot release");
  assert.equal(statusOf("t:1"), "claimed");
  assert.equal(finish("t:1", b, "sent"), "t");
  assert.equal(finish("t:1", b, "failed"), "f", "already final");
});

test("interrupted admin alert: concurrent re-take has one winner", T, async () => {
  assert.equal(outcome(claim("r:1", "report_alert", "now()", RETRY)), "claimed");
  stale("r:1");
  const results = await Promise.all(Array.from({ length: 10 }, () => psqlAsync(claim("r:1", "report_alert", "now()", RETRY))));
  assert.equal(results.filter((r) => r.out.startsWith("claimed")).length, 1, JSON.stringify(results));
  assert.equal(psql("select attempts from public.notification_claims where key = 'r:1'"), "2");
});

test("retries are bounded across ALL attempts (released and interrupted together)", T, () => {
  const t1 = tokenOf(claim("b:1", "report_alert", "now()", RETRY));      // attempt 1
  assert.equal(finish("b:1", t1, "released"), "t");                       // confirmed not sent
  const t2 = tokenOf(claim("b:1", "report_alert", "now()", RETRY));      // attempt 2 (released retry)
  assert.ok(t2);
  stale("b:1");
  const t3 = tokenOf(claim("b:1", "report_alert", "now()", RETRY));      // attempt 3 (interrupted re-take)
  assert.ok(t3);
  assert.equal(finish("b:1", t3, "released"), "t");
  assert.equal(outcome(claim("b:1", "report_alert", "now()", RETRY)), "duplicate", "three attempts used, no fourth");
  assert.equal(statusOf("b:1"), "exhausted");
  assert.equal(psql("select count(*) from public.notification_review_queue where key = 'b:1'"), "1");
});

test("released (confirmed not sent) may be retried by member kinds, bounded; ambiguous never", T, () => {
  const t = tokenOf(claim("u:1", "connect_request", "now()"));
  assert.equal(finish("u:1", t, "unknown", "'timeout'"), "t");
  assert.equal(outcome(claim("u:1", "connect_request", "now()")), "duplicate", "ambiguous is never resent");
  assert.equal(psql("select count(*) from public.notification_review_queue where key = 'u:1'"), "1");
  const t2 = tokenOf(claim("u:2", "connect_request", "now()"));
  assert.equal(finish("u:2", t2, "released", "'429'"), "t");
  assert.equal(outcome(claim("u:2", "connect_request", "now()")), "claimed", "confirmed not dispatched: retry allowed");
});

test("finish: sent is final; refused is final; bad status refused", T, () => {
  const t = tokenOf(claim("f:1", "x", "now()"));
  assert.equal(finish("f:1", t, "sent"), "t");
  assert.equal(outcome(claim("f:1", "x", "now()")), "duplicate");
  const t2 = tokenOf(claim("f:2", "x", "now()"));
  assert.equal(finish("f:2", t2, "failed", "'422'"), "t");
  assert.equal(outcome(claim("f:2", "x", "now()")), "duplicate", "refused is final");
  const t3 = tokenOf(claim("f:3", "x", "now()"));
  assert.throws(() => finish("f:3", t3, "bogus"));
});

test("claim functions are service-role only; the table and queue have no member access", T, () => {
  const as = (role, sql) => psql(`set role ${role}; ${sql}`);
  assert.throws(() => as("authenticated", "select * from public.claim_notification('x','x',now())"));
  assert.throws(() => as("anon", "select * from public.claim_notification('x','x',now())"));
  assert.throws(() => as("authenticated", "select * from public.notification_claims"));
  assert.throws(() => as("authenticated", "select * from public.notification_review_queue"));
  assert.match(as("service_role", "select outcome from public.claim_notification('svc:1','x',now())"), /claimed/);
});

test("admin review queue: admins only; resolving removes the item", T, () => {
  const asAdmin = (sql) => psql(`begin; set local role authenticated; set local "request.jwt.claim.sub" = '99999999-9999-9999-9999-999999999999'; ${sql}; commit;`);
  const asMember = (sql) => psql(`begin; set local role authenticated; set local "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111'; ${sql}; commit;`);
  assert.throws(() => asMember("select * from public.admin_notification_review_queue()"), /not_authorised/);
  assert.throws(() => asMember("select public.admin_resolve_notification('m:1')"), /not_authorised/);
  assert.match(asAdmin("select key from public.admin_notification_review_queue()"), /m:1/);
  assert.match(asAdmin("select public.admin_resolve_notification('m:1', 'checked')"), /t/);
  assert.doesNotMatch(asAdmin("select key from public.admin_notification_review_queue()"), /m:1/);
});

const U1 = "11111111-1111-1111-1111-111111111111";
const target = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const asAdmin = (sql) => psql(`begin; set local role authenticated; set local "request.jwt.claim.sub" = '99999999-9999-9999-9999-999999999999'; ${sql}; commit;`);
const asMember = (sql) => `begin; set local role authenticated; set local "request.jwt.claim.sub" = '${U1}'; ${sql}; commit;`;

test("report cap: 10 concurrent reports of 10 different people leave exactly the cap, none over", T, async () => {
  psql("truncate public.reports");
  // 15 concurrent inserts by one member, each against a different person. Cap is 10.
  const results = await Promise.all(Array.from({ length: 15 }, (_, i) =>
    psqlAsync(asMember(`insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(i + 1)}', 'x')`))));
  assert.equal(psql(`select count(*) from public.reports where reporter_id = '${U1}'`), "10", JSON.stringify(results.map((r) => r.err).filter(Boolean).slice(0, 2)));
  assert.equal(results.filter((r) => /report_rate_limited/.test(r.err)).length, 5);
});

test("report limit holds under RLS: the member cannot read reports, the trigger still counts them", T, () => {
  psql("truncate public.reports");
  assert.equal(psql(asMember("select count(*) from public.reports")), "0");  // RLS: no select policy for members
  psql(asMember(`insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(1)}', 'x')`));
  assert.throws(() => psql(asMember(`insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(1)}', 'x')`)), /report_rate_limited/);
});

test("concurrent duplicate reports of the same person: only one gets in", T, async () => {
  psql("truncate public.reports");
  const results = await Promise.all(Array.from({ length: 8 }, () =>
    psqlAsync(asMember(`insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(9)}', 'x')`))));
  assert.equal(psql(`select count(*) from public.reports where reported_id = '${target(9)}'`), "1", JSON.stringify(results.map((r) => r.err)));
});

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

test("deterministic race: a second insert waits for the first instead of counting a stale view", T, async () => {
  // Session A inserts and holds its transaction open for 1.5 s; B starts
  // 0.5 s later. Without the per-reporter lock B would not see A's row and
  // both would get in.
  psql("truncate public.reports");
  psql(`insert into public.reports (reporter_id, reported_id, reason) select '${U1}', ('00000000-0000-0000-0001-' || lpad(g::text, 12, '0'))::uuid, 'x' from generate_series(1, 9) g`);
  const a = psqlAsync(`begin; set local role authenticated; set local "request.jwt.claim.sub" = '${U1}'; insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(100)}', 'x'); select pg_sleep(1.5); commit;`);
  await delay(500);
  const b = await psqlAsync(asMember(`insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(101)}', 'x')`));
  await a;
  assert.match(b.err, /report_rate_limited/, "the 11th report must be refused");
  assert.equal(psql(`select count(*) from public.reports where reporter_id = '${U1}'`), "10");

  psql("truncate public.reports");
  const a2 = psqlAsync(`begin; set local role authenticated; set local "request.jwt.claim.sub" = '${U1}'; insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(7)}', 'x'); select pg_sleep(1.5); commit;`);
  await delay(500);
  const b2 = await psqlAsync(asMember(`insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(7)}', 'x')`));
  await a2;
  assert.match(b2.err, /report_rate_limited/, "the second report of the same person must be refused");
  assert.equal(psql(`select count(*) from public.reports where reported_id = '${target(7)}'`), "1");
});

test("report timestamps are database-owned: members cannot set created_at, and a privileged writer's back-dating is overwritten", T, () => {
  psql("truncate public.reports");
  assert.throws(() => psql(asMember(`insert into public.reports (reporter_id, reported_id, reason, created_at) values ('${U1}', '${target(1)}', 'x', now() - interval '30 days')`)), /permission denied/);
  // Even a writer that does hold the column (the trigger is the second layer) gets now().
  psql(`insert into public.reports (reporter_id, reported_id, reason, created_at) values ('${U1}', '${target(1)}', 'x', now() - interval '30 days')`);
  psql(`insert into public.reports (reporter_id, reported_id, reason, created_at) values ('${U1}', '${target(2)}', 'x', now() + interval '30 days')`);
  assert.equal(psql("select count(*) from public.reports where created_at > now() - interval '1 minute' and created_at <= now()"), "2");
});

test("back-dating cannot evade the daily cap or the per-target rule (trigger layer)", T, () => {
  psql("truncate public.reports");
  for (let i = 1; i <= 10; i++) psql(`insert into public.reports (reporter_id, reported_id, reason, created_at) values ('${U1}', '${target(i)}', 'x', now() - interval '3 days')`);
  assert.throws(() => psql(`insert into public.reports (reporter_id, reported_id, reason, created_at) values ('${U1}', '${target(50)}', 'x', now() - interval '3 days')`), /report_rate_limited/);
  assert.throws(() => psql(`insert into public.reports (reporter_id, reported_id, reason, created_at) values ('${U1}', '${target(1)}', 'x', now() - interval '3 days')`), /report_rate_limited/);
});

test("members cannot set status, reviewer fields; cannot update or delete reports", T, () => {
  psql("truncate public.reports");
  for (const col of ["status", "reviewed_by", "reviewed_at"]) {
    const val = col === "status" ? "'dismissed'" : col === "reviewed_by" ? `'${U1}'` : "now()";
    assert.throws(() => psql(asMember(`insert into public.reports (reporter_id, reported_id, reason, ${col}) values ('${U1}', '${target(1)}', 'x', ${val})`)), /permission denied/, col);
  }
  psql(asMember(`insert into public.reports (id, reporter_id, reported_id, reason) values (gen_random_uuid(), '${U1}', '${target(1)}', 'x')`));
  assert.throws(() => psql(asMember("update public.reports set status = 'dismissed'")), /permission denied/);
  assert.throws(() => psql(asMember("delete from public.reports")), /permission denied/);
  assert.equal(psql("select status from public.reports"), "open");
});

test("trigger forces status open and clears reviewer fields even for a privileged writer", T, () => {
  psql("truncate public.reports");
  psql(`insert into public.reports (reporter_id, reported_id, reason, status, reviewed_by, reviewed_at) values ('${U1}', '${target(1)}', 'x', 'dismissed', '${U1}', now())`);
  assert.equal(psql("select status || coalesce(reviewed_by::text,'-') || coalesce(reviewed_at::text,'-') from public.reports"), "open--");
});

test("reason must be 1-2000 characters after trimming", T, () => {
  psql("truncate public.reports");
  assert.throws(() => psql(asMember(`insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(1)}', '   ')`)), /report_reason_invalid/);
  assert.throws(() => psql(asMember(`insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(1)}', repeat('a', 2001))`)), /report_reason_invalid/);
  psql(asMember(`insert into public.reports (reporter_id, reported_id, reason) values ('${U1}', '${target(1)}', repeat('a', 2000))`));
});

test("connect_request_id must be a thread between exactly the reporter and the reported person", T, () => {
  psql("truncate public.reports; truncate public.connect_requests cascade");
  const ok = "aaaaaaaa-0000-0000-0000-000000000001", other = "aaaaaaaa-0000-0000-0000-000000000002", rev = "aaaaaaaa-0000-0000-0000-000000000003";
  psql(`insert into public.connect_requests (id, requester_id, recipient_id) values ('${ok}', '${U1}', '${target(1)}'), ('${other}', '${target(5)}', '${target(6)}'), ('${rev}', '${target(2)}', '${U1}')`);
  assert.throws(() => psql(asMember(`insert into public.reports (reporter_id, reported_id, reason, connect_request_id) values ('${U1}', '${target(1)}', 'x', '${other}')`)), /report_thread_invalid/);
  assert.throws(() => psql(asMember(`insert into public.reports (reporter_id, reported_id, reason, connect_request_id) values ('${U1}', '${target(3)}', 'x', '${ok}')`)), /report_thread_invalid/);
  psql(asMember(`insert into public.reports (reporter_id, reported_id, reason, connect_request_id) values ('${U1}', '${target(1)}', 'x', '${ok}')`));
  psql(asMember(`insert into public.reports (reporter_id, reported_id, reason, connect_request_id) values ('${U1}', '${target(2)}', 'x', '${rev}')`));
});

test("reopen: dismissed reports reopen only via the audited admin function; members and plain admins cannot change status", T, () => {
  psql("truncate public.reports; truncate public.admin_actions; truncate public.connect_requests cascade");
  const th = "bbbbbbbb-0000-0000-0000-000000000001", ADM = "99999999-9999-9999-9999-999999999999";
  psql(`insert into public.connect_requests (id, requester_id, recipient_id) values ('${th}', '${U1}', '${target(1)}')`);
  psql(asMember(`insert into public.reports (id, reporter_id, reported_id, reason, connect_request_id) values ('cccccccc-0000-0000-0000-000000000001', '${U1}', '${target(1)}', 'x', '${th}')`));
  const rid = "cccccccc-0000-0000-0000-000000000001";
  // a member cannot reopen or dismiss
  assert.throws(() => psql(asMember(`select public.admin_reopen_report('${rid}', 'a long enough reason')`)), /not_found/);
  assert.throws(() => psql(asMember(`select public.admin_dismiss_report('${rid}')`)), /not_found/);
  // reopen of an open report is refused; dismiss then reopen works
  assert.throws(() => asAdmin(`select public.admin_reopen_report('${rid}', 'a long enough reason')`), /not_found/);
  asAdmin(`select public.admin_dismiss_report('${rid}')`);
  assert.equal(psql(`select status from public.reports`), "dismissed");
  assert.throws(() => asAdmin(`select public.admin_reopen_report('${rid}', 'short')`), /reopen_reason_invalid/);
  asAdmin(`select public.admin_reopen_report('${rid}', 'new evidence from the reported person')`);
  assert.equal(psql(`select status || coalesce(reviewed_by::text,'-') from public.reports`), "open-");
  assert.match(psql("select action || ' ' || detail from public.admin_actions"), /report_reopen .*new evidence/);
  assert.equal(psql("select count(*) from public.admin_actions"), "1");
});

test("report guard: status cannot change outside the functions, facts are immutable, even for the table owner", T, () => {
  const rid = "cccccccc-0000-0000-0000-000000000001";
  assert.throws(() => psql(`update public.reports set status = 'dismissed' where id = '${rid}'`), /report_status_via_function_only/);
  assert.throws(() => psql(`update public.reports set reason = 'edited' where id = '${rid}'`), /report_immutable/);
  assert.throws(() => psql(`update public.reports set created_at = now() - interval '9 days' where id = '${rid}'`), /report_immutable/);
  assert.throws(() => psql(`update public.reports set reporter_id = '${target(9)}' where id = '${rid}'`), /report_immutable/);
  // deleting the thread nulls the pointer; that one change is allowed
  psql("delete from public.connect_requests");
  assert.equal(psql(`select connect_request_id is null from public.reports where id = '${rid}'`), "t");
});

test("reopen refuses old reports and reports whose thread is gone", T, () => {
  const ADM = "99999999-9999-9999-9999-999999999999";
  psql("truncate public.reports");
  psql(`insert into public.reports (id, reporter_id, reported_id, reason, status) values ('cccccccc-0000-0000-0000-000000000002', '${U1}', '${target(2)}', 'x', 'open')`);
  asAdmin(`select public.admin_dismiss_report('cccccccc-0000-0000-0000-000000000002')`);
  assert.throws(() => asAdmin(`select public.admin_reopen_report('cccccccc-0000-0000-0000-000000000002', 'a long enough reason')`), /report_has_no_thread/);
});
