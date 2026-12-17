// Run with node --test scripts/test-notification-claims-sql.mjs
// Real-Postgres tests of the PROPOSED claim and report-limit SQL
// (docs/proposals/*.sql) with synthetic data in a throwaway cluster:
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
    create table public.reports (id uuid primary key default gen_random_uuid(), reporter_id uuid not null, reported_id uuid not null,
      reason text not null default 'x', created_at timestamptz not null default now(), check (reporter_id <> reported_id));
    alter table public.reports enable row level security;
    grant usage on schema public, auth to authenticated, service_role;
    grant insert on public.reports to authenticated; grant all on public.reports to service_role;
    create policy ins on public.reports for insert to authenticated with check (auth.uid() = reporter_id);
  `;
  execFileSync("/bin/bash", ["-c", `cat > ${dir}/shim.sql <<'EOS'\n${shim}\nEOS`]);
  if (isRoot) execFileSync("chmod", ["-R", "a+rX", dir]);
  psqlFile(`${dir}/shim.sql`);
  for (const f of ["0054_notification_claims.sql", "0055_report_rate_limit.sql"]) {
    execFileSync("cp", [new URL(`../docs/proposals/${f}`, import.meta.url).pathname, `${dir}/${f}`]);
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
  `select public.claim_notification('${key}', '${kind}', ${written}${extra})`;

test("20 concurrent workers claim the same notification: exactly one wins", T, async () => {
  const sql = claim("connect_request:A:1", "connect_request", "now()");
  const results = await Promise.all(Array.from({ length: 20 }, () => psqlAsync(sql)));
  const outs = results.map((r) => r.out);
  assert.equal(outs.filter((o) => o === "claimed").length, 1, JSON.stringify(results));
  assert.equal(outs.filter((o) => o === "duplicate").length, 19);
});

test("a future-dated or stale event never qualifies as fresh", T, () => {
  assert.equal(psql(claim("k:future", "x", "now() + interval '1 minute'")), "stale");
  assert.equal(psql(claim("k:old", "x", "now() - interval '11 minutes'")), "stale");
  assert.equal(psql(claim("k:null", "x", "null")), "stale");
  assert.equal(psql("select count(*) from public.notification_claims where key in ('k:future','k:old','k:null')"), "0");
});

test("interrupted member send: never resent automatically, recorded as unknown", T, () => {
  assert.equal(psql(claim("m:1", "connect_request", "now()")), "claimed");
  assert.equal(psql(claim("m:1", "connect_request", "now()")), "duplicate", "still in progress");
  psql("update public.notification_claims set claimed_at = now() - interval '5 minutes' where key = 'm:1'");
  assert.equal(psql(claim("m:1", "connect_request", "now()")), "duplicate", "stale claim is not retaken");
  assert.equal(psql("select status from public.notification_claims where key = 'm:1'"), "unknown");
  assert.equal(psql(claim("m:1", "connect_request", "now()")), "duplicate");
});

test("interrupted admin alert: one re-take, then no more; concurrent re-take has one winner", T, async () => {
  const retry = ", interval '10 minutes', interval '2 minutes', true, 2";
  assert.equal(psql(claim("r:1", "report_alert", "now()", retry)), "claimed");
  psql("update public.notification_claims set claimed_at = now() - interval '5 minutes' where key = 'r:1'");
  const results = await Promise.all(Array.from({ length: 10 }, () => psqlAsync(claim("r:1", "report_alert", "now()", retry))));
  assert.equal(results.filter((r) => r.out === "claimed").length, 1, JSON.stringify(results));
  assert.equal(psql("select attempts from public.notification_claims where key = 'r:1'"), "2");
  psql("update public.notification_claims set claimed_at = now() - interval '5 minutes' where key = 'r:1'");
  assert.equal(psql(claim("r:1", "report_alert", "now()", retry)), "duplicate", "attempts exhausted");
});

test("finish: sent is final, released allows a fresh claim, bad status refused", T, () => {
  assert.equal(psql(claim("f:1", "x", "now()")), "claimed");
  assert.equal(psql("select public.finish_notification('f:1', 'sent', null)"), "t");
  assert.equal(psql(claim("f:1", "x", "now()")), "duplicate");
  assert.equal(psql("select public.finish_notification('f:1', 'failed', 'late')"), "f", "already final");
  assert.equal(psql(claim("f:2", "x", "now()")), "claimed");
  assert.equal(psql("select public.finish_notification('f:2', 'released', 'no key')"), "t");
  assert.equal(psql(claim("f:2", "x", "now()")), "claimed", "released row can be claimed again");
  assert.throws(() => psql("select public.finish_notification('f:2', 'bogus', null)"));
});

test("claim functions are service-role only; the table has no member access", T, () => {
  const as = (role, sql) => psql(`set role ${role}; ${sql}`);
  assert.throws(() => as("authenticated", "select public.claim_notification('x','x',now())"));
  assert.throws(() => as("anon", "select public.claim_notification('x','x',now())"));
  assert.throws(() => as("authenticated", "select * from public.notification_claims"));
  assert.equal(as("service_role", "select public.claim_notification('svc:1','x',now())").split("\n").pop(), "claimed");
});

const U1 = "11111111-1111-1111-1111-111111111111";
const target = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const asMember = (sql) => `begin; set local role authenticated; set local "request.jwt.claim.sub" = '${U1}'; ${sql}; commit;`;

test("report cap: 10 concurrent reports of 10 different people leave exactly the cap, none over", T, async () => {
  psql("truncate public.reports");
  // 15 concurrent inserts by one member, each against a different person. Cap is 10.
  const results = await Promise.all(Array.from({ length: 15 }, (_, i) =>
    psqlAsync(asMember(`insert into public.reports (reporter_id, reported_id) values ('${U1}', '${target(i + 1)}')`))));
  assert.equal(psql(`select count(*) from public.reports where reporter_id = '${U1}'`), "10", JSON.stringify(results.map((r) => r.err).filter(Boolean).slice(0, 2)));
  assert.equal(results.filter((r) => /report_rate_limited/.test(r.err)).length, 5);
});

test("report limit holds under RLS: the member cannot read reports, the trigger still counts them", T, () => {
  psql("truncate public.reports");
  assert.throws(() => psql(asMember("select count(*) from public.reports")), /permission denied/);
  psql(asMember(`insert into public.reports (reporter_id, reported_id) values ('${U1}', '${target(1)}')`));
  assert.throws(() => psql(asMember(`insert into public.reports (reporter_id, reported_id) values ('${U1}', '${target(1)}')`)), /report_rate_limited/);
});

test("concurrent duplicate reports of the same person: only one gets in", T, async () => {
  psql("truncate public.reports");
  const results = await Promise.all(Array.from({ length: 8 }, () =>
    psqlAsync(asMember(`insert into public.reports (reporter_id, reported_id) values ('${U1}', '${target(9)}')`))));
  assert.equal(psql(`select count(*) from public.reports where reported_id = '${target(9)}'`), "1", JSON.stringify(results.map((r) => r.err)));
});

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

test("deterministic race: a second insert waits for the first instead of counting a stale view", T, async () => {
  // Session A inserts and holds its transaction open for 1.5 s; B starts
  // 0.5 s later. Without the per-reporter lock B would not see A's row and
  // both would get in.
  psql("truncate public.reports");
  psql(`insert into public.reports (reporter_id, reported_id) select '${U1}', ('00000000-0000-0000-0001-' || lpad(g::text, 12, '0'))::uuid from generate_series(1, 9) g`);
  const a = psqlAsync(`begin; set local role authenticated; set local "request.jwt.claim.sub" = '${U1}'; insert into public.reports (reporter_id, reported_id) values ('${U1}', '${target(100)}'); select pg_sleep(1.5); commit;`);
  await delay(500);
  const b = await psqlAsync(asMember(`insert into public.reports (reporter_id, reported_id) values ('${U1}', '${target(101)}')`));
  await a;
  assert.match(b.err, /report_rate_limited/, "the 11th report must be refused");
  assert.equal(psql(`select count(*) from public.reports where reporter_id = '${U1}'`), "10");

  psql("truncate public.reports");
  const a2 = psqlAsync(`begin; set local role authenticated; set local "request.jwt.claim.sub" = '${U1}'; insert into public.reports (reporter_id, reported_id) values ('${U1}', '${target(7)}'); select pg_sleep(1.5); commit;`);
  await delay(500);
  const b2 = await psqlAsync(asMember(`insert into public.reports (reporter_id, reported_id) values ('${U1}', '${target(7)}')`));
  await a2;
  assert.match(b2.err, /report_rate_limited/, "the second report of the same person must be refused");
  assert.equal(psql(`select count(*) from public.reports where reported_id = '${target(7)}'`), "1");
});
