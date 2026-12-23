// Run with: RUN_PG_TESTS=1 node --test scripts/test-channels-db.mjs
// Migrations 0084 (push_subscriptions) and 0085 (channel_bindings) on a THROWAWAY PostgreSQL with the
// whole earlier chain plus the auth shim. Never touches Supabase. Synthetic users only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const root = "/usr/lib/postgresql";
const ver = existsSync(root) ? readdirSync(root).sort((a, b) => a - b).pop() : null;
const bin = ver ? join(root, ver, "bin") : null;
const skip = process.env.RUN_PG_TESTS === "1" && bin && existsSync(join(bin, "initdb")) ? false : "set RUN_PG_TESTS=1 (needs local PostgreSQL)";
const PORT = "5448";
const isRoot = process.getuid?.() === 0;
const M = join(REPO, "supabase/migrations");
const U = (c) => `00000000-0000-0000-0000-00000000000${c}`;
let dir;

const server = (cmd) => isRoot ? execFileSync("su", ["pgtest", "-s", "/bin/bash", "-c", cmd]) : execFileSync("/bin/bash", ["-c", cmd]);
const args = (db) => ["-h", "/tmp", "-p", PORT, "-U", "postgres", "-d", db, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"];
const opts = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26 };
const sql = (q, db = "t") => execFileSync(join(bin, "psql"), [...args(db), "-c", q], opts).trim();
const file = (f, db = "t") => execFileSync(join(bin, "psql"), [...args(db), "-f", f], opts);
const owner = (q) => sql(q);
/** Runs q as a signed-in member ('1'..'3'), 'anon' or 'service'; the transaction is never committed.
 *  Returns 'ok:<output>' or 'refused:<error message>'. */
const tryAs = (who, q) => {
  const role = who === "service" ? "service_role" : who === "anon" ? "anon" : "authenticated";
  const sub = ["service", "anon"].includes(who) ? "" : U(who);
  const script = `begin; set local role ${role}; select set_config('request.jwt.claim.sub','${sub}',true) \\g /dev/null\n${q};\nrollback;`;
  try {
    return "ok:" + execFileSync(join(bin, "psql"), args("t"), { ...opts, stdio: ["pipe", "pipe", "pipe"], input: script }).trim();
  } catch (e) { return "refused:" + (/ERROR:\s+(.*)/.exec(String(e.stderr))?.[1] ?? "?"); }
};

before(() => {
  if (skip) return;
  dir = isRoot ? "/var/tmp/pgt-channels" : mkdtempSync(join(tmpdir(), "pgt-"));
  if (isRoot) {
    try { execFileSync("id", ["pgtest"], { stdio: "ignore" }); } catch { execFileSync("useradd", ["-M", "pgtest"]); }
    execFileSync("rm", ["-rf", dir]); execFileSync("mkdir", ["-p", dir]); execFileSync("chown", ["pgtest", dir]);
  }
  server(`${bin}/initdb -D ${dir}/d -U postgres --auth=trust >/dev/null`);
  server(`${bin}/pg_ctl -D ${dir}/d -o "-k /tmp -p ${PORT} -c listen_addresses=127.0.0.1" -l ${dir}/log -w start >/dev/null`);
  sql("create database t", "postgres");
  sql("alter database t set search_path to public, extensions", "postgres");
  file(join(REPO, "scripts/pg-chain/shim.sql"));
  for (const f of readdirSync(M).sort()) if (f.endsWith(".sql") && Number(f.slice(0, 4)) <= 81) file(join(M, f));
  sql(`insert into auth.users (id, email, raw_user_meta_data) values ${[1, 2, 3].map((i) => `('${U(i)}', 'u${i}@example.invalid', '{"age_confirmed": true}')`).join(",")}`);
  file(join(M, "0084_push_subscriptions.sql"));
  file(join(M, "0085_channel_bindings.sql"));
});
after(() => { if (!skip) server(`${bin}/pg_ctl -D ${dir}/d -m immediate stop >/dev/null; rm -rf ${dir}/d`); });

const tok = (n) => "T".repeat(24) + n;
const ins = (uid, platform = "ios", n = "1", extra = "") =>
  `insert into public.push_subscriptions (user_id, platform, endpoint) values ('${U(uid)}', '${platform}', '${tok(n)}')${extra}`;

test("migrations re-run cleanly", { skip }, () => {
  file(join(M, "0084_push_subscriptions.sql")); file(join(M, "0085_channel_bindings.sql"));
});

test("push: member adds own device; generic lock screen by default", { skip }, () => {
  assert.equal(tryAs("1", ins("1") + " returning show_details"), "ok:f");
});
test("push: cannot add a device for someone else", { skip }, () => {
  assert.match(tryAs("1", ins("2")), /^refused/);
});
test("push: anon and strangers see nothing", { skip }, () => {
  owner(ins("1", "ios", "9"));
  assert.match(tryAs("anon", "select count(*) from public.push_subscriptions"), /refused/);
  assert.equal(tryAs("2", "select count(*) from public.push_subscriptions"), "ok:0");
  assert.equal(tryAs("1", "select count(*) from public.push_subscriptions"), "ok:1");
  owner("delete from public.push_subscriptions");
});
test("push: a member cannot move a token to another account or change it", { skip }, () => {
  owner(ins("1", "ios", "8"));
  assert.match(tryAs("1", `update public.push_subscriptions set user_id = '${U(2)}'`), /refused/);
  assert.match(tryAs("1", `update public.push_subscriptions set endpoint = '${tok("x")}'`), /refused/);
  assert.equal(tryAs("2", `update public.push_subscriptions set revoked_at = now() returning 1`), "ok:");
  assert.equal(owner("select count(*) from public.push_subscriptions where revoked_at is not null"), "0");
  owner("delete from public.push_subscriptions");
});
test("push: web needs https and keys; native must not carry keys", { skip }, () => {
  assert.match(tryAs("1", `insert into public.push_subscriptions (user_id, platform, endpoint, p256dh, auth_secret) values ('${U(1)}','web','http://insecure.example/abcdefghijklmnop','k','a')`), /refused/);
  assert.match(tryAs("1", `insert into public.push_subscriptions (user_id, platform, endpoint) values ('${U(1)}','web','https://push.example/abcdefghijklmnop')`), /refused/);
  assert.match(tryAs("1", `insert into public.push_subscriptions (user_id, platform, endpoint, p256dh, auth_secret) values ('${U(1)}','web','https://push.example/abcdefghijklmnop','k','a') returning platform`), /^ok:.*web/);
  assert.match(tryAs("1", `insert into public.push_subscriptions (user_id, platform, endpoint, p256dh, auth_secret) values ('${U(1)}','ios','${tok("k")}','k','a')`), /refused/);
});
test("push: at most 10 active devices, a revoked one frees a slot", { skip }, () => {
  for (let i = 0; i < 10; i++) owner(ins("1", "android", String(i)));
  assert.match(tryAs("1", ins("1", "android", "z")), /too many/);
  owner("update public.push_subscriptions set revoked_at = now() where endpoint like '%0'");
  assert.match(tryAs("1", ins("1", "android", "z")), /^ok/);
  owner("delete from public.push_subscriptions");
});
test("push: deleting the account removes devices", { skip }, () => {
  owner(`insert into auth.users (id, email) values ('${U(7)}', 'u7@example.invalid')`);
  owner(ins("7", "ios", "d"));
  owner(`delete from auth.users where id = '${U(7)}'`);
  assert.equal(owner(`select count(*) from public.push_subscriptions where user_id = '${U(7)}'`), "0");
});

const bind = (uid, ch = "whatsapp", addr = "+972501234567", extra = "") =>
  `insert into public.channel_bindings (user_id, channel, address${extra ? ", " + extra.split("=")[0] : ""}) values ('${U(uid)}', '${ch}', '${addr}'${extra ? ", " + extra.split("=")[1] : ""})`;
const verified = (uid, ch, addr) =>
  `insert into public.channel_bindings (user_id, channel, address, verified_at, opted_in_at) values ('${U(uid)}', '${ch}', '${addr}', now(), now())`;

test("bindings: members cannot create or verify a binding themselves", { skip }, () => {
  assert.match(tryAs("1", bind("1")), /refused/);
  assert.match(tryAs("1", `update public.channel_bindings set verified_at = now()`), /refused/);
});
test("bindings: the server creates; the owner reads own, never the code", { skip }, () => {
  owner(`insert into public.channel_bindings (user_id, channel, address, code_hash) values ('${U(1)}','whatsapp','+972501234567','secrethash')`);
  assert.match(tryAs("1", "select * from public.channel_bindings"), /^refused:permission denied/);
  assert.match(tryAs("1", "select count(*) from (select id, address from public.channel_bindings) s"), /^ok:1/);
  assert.match(tryAs("1", "select code_hash from public.channel_bindings"), /refused/);
  assert.match(tryAs("2", "select count(*) from (select id from public.channel_bindings) s"), /^ok:0/);
  owner("delete from public.channel_bindings");
});
test("bindings: a verified number belongs to one member (shared or recycled phone)", { skip }, () => {
  owner(verified("1", "whatsapp", "+972501234567"));
  assert.throws(() => owner(verified("2", "whatsapp", "+972501234567")), /duplicate key|channel_bindings_one_owner/);
  owner(verified("2", "sms_commands", "+972501234567")); // another channel is a separate binding
  owner("update public.channel_bindings set revoked_at = now(), revoked_reason = 'number_reassigned' where user_id = '" + U(1) + "'");
  owner(verified("2", "whatsapp", "+972501234567")); // freed after revoke
  owner("delete from public.channel_bindings");
});
test("bindings: verified requires recorded consent", { skip }, () => {
  assert.throws(() => owner(`insert into public.channel_bindings (user_id, channel, address, verified_at) values ('${U(1)}','whatsapp','+12125550123', now())`), /binding_verified_has_consent/);
});
test("bindings: bad numbers and channels are refused", { skip }, () => {
  assert.throws(() => owner(bind("1", "whatsapp", "0501234567")), /check/);
  assert.throws(() => owner(bind("1", "telegram", "+972501234567")), /check/);
});
test("bindings: at most 3 pending at once", { skip }, () => {
  for (const n of ["+12125550101", "+12125550102", "+12125550103"]) owner(bind("1", "whatsapp", n));
  assert.throws(() => owner(bind("1", "whatsapp", "+12125550104")), /too many pending/);
  owner("delete from public.channel_bindings");
});
test("bindings: member can unlink; account deletion removes bindings, events keep only a hash", { skip }, () => {
  owner(verified("1", "whatsapp", "+972501234567"));
  assert.match(tryAs("1", "delete from public.channel_bindings returning 1"), /^ok:1/);
  owner(verified("3", "whatsapp", "+972501234568"));
  owner(`insert into public.channel_binding_events (user_id, channel, address_hash, event) values ('${U(3)}','whatsapp','${"a".repeat(64)}','opt_in')`);
  owner(`delete from auth.users where id = '${U(3)}'`);
  assert.equal(owner(`select count(*) from public.channel_bindings where user_id = '${U(3)}'`), "0");
  assert.equal(owner(`select count(*) from public.channel_binding_events where user_id is null`), "1");
  assert.match(tryAs("1", "select count(*) from public.channel_binding_events"), /refused/);
  assert.throws(() => owner(`insert into public.channel_binding_events (channel, address_hash, event) values ('whatsapp','+972501234567','opt_in')`), /check/);
});
test("rollback removes everything and re-runs", { skip }, () => {
  file(join(REPO, "docs/operations/rollbacks/0084-0085-rollback.sql"));
  assert.equal(owner("select count(*) from pg_tables where tablename in ('push_subscriptions','channel_bindings','channel_binding_events')"), "0");
  file(join(REPO, "docs/operations/rollbacks/0084-0085-rollback.sql"));
});
