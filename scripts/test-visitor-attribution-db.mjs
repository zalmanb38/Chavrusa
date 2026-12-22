// Run with: RUN_PG_TESTS=1 node --test scripts/test-visitor-attribution-db.mjs
//
// Migration 0080 on a throwaway PostgreSQL with the whole migration chain. Skipped without RUN_PG_TESTS=1 or without
// local PostgreSQL binaries. Creates and removes its own cluster; synthetic accounts only; never touches Supabase.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { after, before, beforeEach, test } from "node:test";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const root = "/usr/lib/postgresql";
const ver = existsSync(root) ? readdirSync(root).sort((a, b) => a - b).pop() : null;
const bin = ver ? join(root, ver, "bin") : null;
const have = process.env.RUN_PG_TESTS === "1" && bin && existsSync(join(bin, "initdb"));
const skip = have ? false : "set RUN_PG_TESTS=1 (needs local PostgreSQL) to run the database tests";
const PORT = "5451";
const isRoot = process.getuid?.() === 0;
const MIGRATIONS = join(REPO, "supabase/migrations");
const M80 = join(MIGRATIONS, "0080_visitor_attribution.sql");
const ROLLBACK = join(REPO, "docs/operations/rollbacks/0080-rollback.sql");
let dir;

const server = (cmd) => isRoot ? execFileSync("su", ["pgtest", "-s", "/bin/bash", "-c", cmd]) : execFileSync("/bin/bash", ["-c", cmd]);
const args = (db) => ["-h", "/tmp", "-p", PORT, "-U", "postgres", "-d", db, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
const opts = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26 };
const sql = (q, db = "t") => execFileSync(join(bin, "psql"), [...args(db), "-c", q], opts).trim();
const file = (f, db = "t") => execFileSync(join(bin, "psql"), [...args(db), "-f", f], opts);
const later = (q) => promisify(execFile)(join(bin, "psql"), [...args("t"), "-c", q]).then((r) => r.stdout.trim());
const fails = (q, why) => assert.throws(() => sql(q), (e) => why.test(e.stderr), q);

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const as = (role, uid = "") => `set role ${role}; set "request.jwt.claim.sub" = '${uid}'; set "request.jwt.claim.role" = '${role}';`;
const FROM = "now() - interval '3 days'";
const visit = (s = "whatsapp", c = "social-square") => `${as("service_role")} select public.attribution_add_visit('${s}', 'social', '${c}');`;
const register = (n, s = "whatsapp", from = FROM) => `${as("service_role")} select public.attribution_add_registration('${id(n)}', '${s}', ${from});`;
const account = (n, { age = true, verified = true, made = "now()" } = {}) => sql(`insert into auth.users (id, email, raw_user_meta_data, created_at, email_confirmed_at)
  values ('${id(n)}', 'm${n}@example.invalid', '${age ? '{"age_confirmed": true}' : "{}"}', ${made}, ${verified ? "now()" : "null"});`);
const report = () => sql(`${as("authenticated", id(1))} select section || '|' || coalesce(to_char(month, 'YYYY-MM'), '') || '|' || coalesce(source, '') || '|' || coalesce(content, '') || '|' || coalesce(visits::text, '-') || '|' || coalesce(registrations::text, '-') from public.attribution_report();`).split("\n").filter(Boolean).sort();
const NOW = "date_trunc('month', now() at time zone 'UTC')::date", back = (n) => `(${NOW} - interval '${n} month')::date`;
const name = (n) => sql(`select to_char(${back(n)}, 'YYYY-MM')`);
/** Replaces the totals: visits and registrations are {monthsAgo: {source: n}}. */
const totals = (visits, registrations) => {
  const rows = (o, f) => Object.entries(o).flatMap(([m, by]) => Object.entries(by).filter(([, n]) => n).map(([s, n]) => f(back(m), s, n))).join(", ");
  const v = rows(visits, (m, s, n) => `(${m}, '${s}', 'social', 'story', ${n})`), r = rows(registrations, (m, s, n) => `(${m}, '${s}', ${n})`);
  sql(`truncate public.attribution_visits, public.attribution_registrations;${v ? `insert into public.attribution_visits values ${v};` : ""}${r ? `insert into public.attribution_registrations values ${r};` : ""}`);
};
const regs = () => sql("select coalesce(string_agg(source || '=' || registrations, ',' order by source), '') from public.attribution_registrations");

before(() => {
  if (skip) return;
  dir = isRoot ? "/var/tmp/pgt-attribution" : mkdtempSync(join(tmpdir(), "pgt-"));
  if (isRoot) {
    try { execFileSync("id", ["pgtest"], { stdio: "ignore" }); } catch { execFileSync("useradd", ["-M", "pgtest"]); }
    execFileSync("rm", ["-rf", dir]); execFileSync("mkdir", ["-p", dir]); execFileSync("chown", ["pgtest", dir]);
  }
  server(`${bin}/initdb -D ${dir}/d -U postgres --auth=trust >/dev/null`);
  server(`${bin}/pg_ctl -D ${dir}/d -o "-k /tmp -p ${PORT} -c listen_addresses=" -l ${dir}/log -w start >/dev/null`);
  sql("create database t", "postgres");
  sql("alter database t set search_path to public, extensions", "postgres");
  file(join(REPO, "scripts/pg-chain/shim.sql"));
  // The shim's auth.users may lack the one Auth column 0080 reads.
  sql("alter table auth.users add column if not exists email_confirmed_at timestamptz, add column if not exists created_at timestamptz default now()");
  // Supabase grants service_role everything on new public tables; 0080 must take that away.
  sql("alter default privileges in schema public grant all on tables to service_role, authenticated, anon");
  for (const f of readdirSync(MIGRATIONS).sort()) if (f.endsWith(".sql") && Number(f.slice(0, 4)) <= 80) file(join(MIGRATIONS, f));
  file(M80); // again: re-runnable
});
after(() => { if (!skip) server(`${bin}/pg_ctl -D ${dir}/d -m immediate stop >/dev/null; rm -rf ${dir}/d`); });
beforeEach(() => {
  if (skip) return;
  sql(`delete from auth.users; truncate public.attribution_visits, public.attribution_registrations, public.attribution_counted;
       update public.attribution_limit set in_minute = 0, held_back = 0;`);
  account(1, { made: "now() - interval '90 days'" });
  sql(`${as("service_role")} update public.profiles set is_admin = true where id = '${id(1)}'`);
});

test("nobody can read or write the tables directly, the server's own role included", { skip }, () => {
  for (const r of ["anon", "authenticated", "service_role"]) for (const t of ["visits", "registrations", "counted", "limit"]) {
    fails(`${as(r)} select * from public.attribution_${t}`, /permission denied/);
    fails(`${as(r)} delete from public.attribution_${t}`, /permission denied/);
  }
});
test("members and visitors cannot add to a total or read the report", { skip }, () => {
  account(2);
  for (const r of ["anon", "authenticated"]) {
    fails(`${as(r, id(2))} select public.attribution_add_visit('flyer', 'print', 'flyer-a4')`, /permission denied/);
    fails(`${as(r, id(2))} select public.attribution_add_registration('${id(2)}', 'flyer', now())`, /permission denied/);
    fails(`${as(r, id(2))} select * from public.attribution_report()`, /permission denied|not allowed/);
  }
});
test("no column anywhere ties a source to an account", { skip }, () => {
  assert.equal(sql("select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_name = 'attribution_counted'"), "user_id");
  assert.equal(sql("select string_agg(distinct column_name, ',' order by column_name) from information_schema.columns where table_name in ('attribution_visits', 'attribution_registrations')"), "content,medium,month,registrations,source,visits");
  account(2); sql(register(2));
  assert.equal(sql(`select raw_user_meta_data::text like '%whatsapp%' from auth.users where id = '${id(2)}'`), "f");
  assert.equal(sql(`select p::text like '%whatsapp%' from public.profiles p where id = '${id(2)}'`), "f");
});
test("one account is counted once, whatever it asks", { skip }, async () => {
  account(2);
  assert.equal(sql(register(2)), "counted");
  assert.equal(sql(register(2)), "already");
  assert.equal(sql(register(2, "collive")), "already");
  assert.equal(regs(), "whatsapp=1");
  account(3);
  const all = await Promise.all(Array.from({ length: 12 }, () => later(register(3))));
  assert.deepEqual(all.filter((r) => r === "counted").length, 1);
  assert.equal(regs(), "whatsapp=2");
});
test("only a finished registration counts: verified address and 18+ confirmation", { skip }, () => {
  account(2, { verified: false }); assert.equal(sql(register(2)), "not_yet");
  sql(`update auth.users set email_confirmed_at = now() where id = '${id(2)}'`); assert.equal(sql(register(2)), "counted");
  account(3, { age: false }); assert.equal(sql(register(3)), "not_yet"); // Google, before the 18+ screen
  sql(`insert into public.age_confirmations (user_id) values ('${id(3)}')`); assert.equal(sql(register(3)), "counted");
  assert.equal(regs(), "whatsapp=2");
});
test("existing members, old accounts and unknown ids are never counted", { skip }, () => {
  assert.equal(sql(register(1)), "not_eligible");
  account(2, { made: "now() - interval '4 days'" }); assert.equal(sql(register(2)), "not_eligible");
  assert.equal(sql(register(99)), "not_eligible");
  account(3); assert.equal(sql(register(3, "flyer", "null")), "not_eligible");
  assert.equal(regs(), "");
});
test("no account can be counted again when its mark expires, at any age", { skip }, () => {
  // Walks one counted account through its life in steps around both limits, tidying and asking again at every step.
  account(2); assert.equal(sql(register(2, "whatsapp", "now() - interval '90 days'")), "counted");
  const marks = [];
  for (const age of ["1 hour", "6 days 23 hours", "7 days", "7 days 1 minute", "7 days 23 hours 59 minutes", "8 days", "8 days 1 minute", "9 days", "60 days"]) {
    sql(`update auth.users set created_at = now() - interval '${age}' where id = '${id(2)}'`);
    sql(visit()); // tidies
    marks.push(sql("select count(*) from public.attribution_counted"));
    assert.notEqual(sql(register(2, "collive", "now() - interval '90 days'")), "counted", age);
  }
  assert.deepEqual(marks, ["1", "1", "1", "1", "1", "0", "0", "0", "0"]);
  assert.equal(regs(), "whatsapp=1");
});
test("measuring from an earlier date, or asking late, never counts an existing member", { skip }, () => {
  account(2, { made: "now() - interval '8 days'" }); account(3, { made: "now() - interval '7 days 1 minute'" });
  for (const n of [1, 2, 3]) assert.equal(sql(register(n, "flyer", "'2020-01-01'")), "not_eligible");
  assert.equal(regs(), "");
});
test("a deleted account takes its mark with it, and the totals stay", { skip }, () => {
  account(3); sql(register(3)); sql(`delete from auth.users where id = '${id(3)}'`);
  assert.equal(sql("select count(*) from public.attribution_counted"), "0");
  assert.equal(regs(), "whatsapp=1");
});
test("visits add up, stop at 60 a minute, and say how many were held back", { skip }, async () => {
  await Promise.all(Array.from({ length: 20 }, () => later(visit())));
  assert.equal(sql("select sum(visits) from public.attribution_visits"), "20");
  sql("update public.attribution_limit set in_minute = 60, minute_start = date_trunc('minute', now())");
  const [m] = [sql("select extract(second from now()) < 58")];
  if (m === "t") { assert.equal(sql(visit()), "f"); assert.ok(report().includes("held||||1|-")); }
  sql("update public.attribution_limit set minute_start = minute_start - interval '1 minute'");
  assert.equal(sql(visit()), "t");
});
test("odd labels are refused", { skip }, () => {
  for (const s of ["Moshe Cohen", "a@b.c", "", "x".repeat(41)]) fails(visit(s), /violates check/);
});
test("the report rounds down, and shows finished months only", { skip }, () => {
  totals({ 0: { whatsapp: 99 }, 1: { whatsapp: 43, flyer: 4 } }, { 0: { whatsapp: 50, direct: 50 }, 1: { whatsapp: 9, flyer: 4, collive: 3, direct: 12 } });
  const L = name(1);
  assert.deepEqual(report(), [`ad|${L}|flyer|story|0|-`, `ad|${L}|whatsapp|story|40|-`, `source|${L}|direct||0|10`, `source|${L}|flyer||0|0`, `source|${L}|whatsapp||40|5`].sort());
  // collive has 3 registrations and no visits: it must not appear at all, because its name alone would say something.
});
test("watching the page as someone visits and joins shows nothing, the first ever visit included", { skip }, () => {
  const was = report(); assert.deepEqual(was, []);
  for (let i = 0; i < 7; i++) sql(visit());
  account(2); sql(register(2));
  assert.deepEqual(report(), was);
});
test("a month is withheld whole when knowing who joined would show where they came from", { skip }, () => {
  const shown = (r) => { totals({ 1: { whatsapp: 50, flyer: 50 } }, { 1: r }); return report().some((l) => l.startsWith("source") && !l.endsWith("|-")); };
  assert.equal(shown({ whatsapp: 5 }), false); // five joined, all from one place
  assert.equal(shown({ whatsapp: 30, direct: 4 }), false);
  assert.equal(shown({ whatsapp: 4, flyer: 4 }), false);
  assert.equal(shown({ whatsapp: 30, direct: 5 }), true);
  assert.equal(shown({ whatsapp: 4, flyer: 3, direct: 2 }), true); // every one of them "under 5"
  // Which source was the large one is not given away: swapping them changes nothing.
  totals({ 1: { whatsapp: 50, flyer: 50 } }, { 1: { whatsapp: 30, flyer: 2 } }); const a = report();
  totals({ 1: { whatsapp: 50, flyer: 50 } }, { 1: { whatsapp: 2, flyer: 30 } }); assert.deepEqual(report(), a);
});
test("hidden numbers cannot be told apart by any total or comparison of periods", { skip }, () => {
  // Pairs of databases that differ only in what must stay hidden. If any figure, sum or difference could reveal it, the
  // two reports would differ somewhere. They must be identical, row for row.
  let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const S = ["whatsapp", "flyer", "collive", "direct"];
  for (let i = 0; i < 25; i++) {
    const v = [{}, {}], r = [{}, {}];
    for (const m of [1, 2, 3]) {
      const base = Object.fromEntries(S.map((s) => [s, [rnd(8) * 5, rnd(4) * 5]]));
      for (const k of [0, 1]) {
        v[k][m] = Object.fromEntries(S.filter((s) => s !== "direct").map((s) => [s, Math.max(1, base[s][0] + rnd(5))]));
        r[k][m] = Object.fromEntries(S.map((s) => [s, base[s][1] + rnd(5)]));
      }
      // Same side of the "5 from elsewhere" rule for both, which is itself something the report says.
      const open = (x) => { const n = Object.values(x); return n.reduce((a, b) => a + b, 0) - Math.max(...n) >= 5; };
      if (open(r[0][m]) !== open(r[1][m])) r[1][m] = r[0][m];
    }
    totals(v[0], r[0]); const one = report(); totals(v[1], r[1]);
    assert.deepEqual(report(), one, JSON.stringify([v, r]));
  }
});
test("the check in the approval package says ok, and notices a problem", { skip }, () => {
  const md = readFileSync(join(REPO, "docs/operations/visitor-attribution.md"), "utf8");
  const [check, count] = [...md.matchAll(/```sql\r?\n([\s\S]*?)```/g)].map((m) => m[1]);
  const lines = sql(check).split("\n");
  assert.equal(lines.length, 7);
  assert.ok(lines.every((l) => l.endsWith("|ok")), lines.join("\n"));
  assert.match(sql("begin; grant select on public.attribution_visits to authenticated;" + check.replace(/;\s*$/, "") + "; rollback;"), /no direct table access\|PROBLEM/);
  sql(visit("other")); assert.equal(sql(count), "1|0|0");
});
test("the rollback removes everything and 0080 can be applied again", { skip }, () => {
  file(ROLLBACK);
  assert.equal(sql("select (select count(*) from pg_class where relname like 'attribution_%') + (select count(*) from pg_proc where proname like 'attribution_%')"), "0");
  file(M80);
  assert.equal(sql(visit()), "t");
});
