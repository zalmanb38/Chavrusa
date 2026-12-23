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
const FCM = "https://fcm.googleapis.com/fcm/send/abcdefghijklmnop";
const reg = (uid, endpoint, platform = "web") =>
  `select public.register_push_device('${U(uid)}', '${platform}', '${endpoint}', ${platform === "web" ? "'k', 'a'" : "null, null"})`;

test("migrations re-run cleanly", { skip }, () => {
  file(join(M, "0084_push_subscriptions.sql")); file(join(M, "0085_channel_bindings.sql"));
});

test("push: members cannot insert devices directly; only the server registers", { skip }, () => {
  assert.match(tryAs("1", ins("1")), /^refused/);
  assert.match(tryAs("1", reg(1, FCM)), /^refused/); // function is service-only
  assert.match(tryAs("service", reg(1, FCM)), /^ok:/);
  owner("delete from public.push_subscriptions");
});
test("push: new device defaults to generic lock-screen text", { skip }, () => {
  owner(reg(1, FCM));
  assert.equal(owner("select show_details from public.push_subscriptions"), "f");
  owner("delete from public.push_subscriptions");
});
test("push: web endpoints must be real push services (SSRF allow-list)", { skip }, () => {
  for (const bad of [
    "https://localhost:8443/internal/xxxxxx", "https://169.254.169.254/latest/meta-data", "https://127.0.0.1/x/xxxxxxxxxxxx",
    "https://fcm.googleapis.com@evil.example/abcdefghij", "https://fcm.googleapis.com:8443/abcdefghijkl", "http://fcm.googleapis.com/abcdefghijklm",
    "https://evil.example/fcm.googleapis.com/abcdef", "https://fcm.googleapis.com.evil.example/abcdefghij", "https://10.0.0.5/abcdefghijklm",
  ]) assert.throws(() => owner(reg(1, bad)), /push_web_shape|check/, bad);
  for (const good of [FCM, "https://updates.push.services.mozilla.com/wpush/v2/abcdefghijkl", "https://web.push.apple.com/abcdefghijkl", "https://wns2-par02p.notify.windows.com/w/?token=abcdefghij"])
    owner(reg(1, good));
  owner("delete from public.push_subscriptions");
});
test("push: native tokens carry no keys; web needs keys", { skip }, () => {
  assert.throws(() => owner(`insert into public.push_subscriptions (user_id, platform, endpoint) values ('${U(1)}','web','${FCM}')`), /check/);
  assert.throws(() => owner(`insert into public.push_subscriptions (user_id, platform, endpoint, p256dh, auth_secret) values ('${U(1)}','ios','${tok("k")}','k','a')`), /check/);
  owner(reg(1, tok("n"), "ios"));
  owner("delete from public.push_subscriptions");
});
test("push: a device that changes hands moves to the new member, neutral result, old owner stops getting alerts", { skip }, () => {
  owner(reg(1, FCM));
  owner("update public.push_subscriptions set show_details = true");
  const idB = owner(reg(2, FCM));
  assert.match(idB, /^[0-9a-f-]{36}$/); // no error, no hint that the token existed
  assert.equal(owner(`select count(*) from public.push_subscriptions where user_id = '${U(1)}'`), "0");
  assert.equal(owner(`select user_id::text || ':' || show_details from public.push_subscriptions`), `${U(2)}:false`);
  owner("delete from public.push_subscriptions");
});
test("push: owner-only reads, no secrets, no tampering", { skip }, () => {
  owner(reg(1, FCM));
  assert.match(tryAs("anon", "select count(*) from public.push_subscriptions"), /refused/);
  assert.equal(tryAs("2", "select count(*) from public.push_subscriptions"), "ok:0");
  assert.equal(tryAs("1", "select count(*) from public.push_subscriptions"), "ok:1");
  assert.match(tryAs("1", "select p256dh from public.push_subscriptions"), /^refused/);
  assert.match(tryAs("1", "select auth_secret from public.push_subscriptions"), /^refused/);
  assert.match(tryAs("1", `update public.push_subscriptions set user_id = '${U(2)}'`), /^refused/);
  assert.match(tryAs("1", `update public.push_subscriptions set endpoint = '${FCM}x'`), /^refused/);
  assert.match(tryAs("1", `update public.push_subscriptions set created_at = '2999-01-01'`), /^refused/);
  assert.equal(tryAs("2", `update public.push_subscriptions set revoked_at = now() returning 1`), "ok:");
  assert.equal(owner("select count(*) from public.push_subscriptions where revoked_at is not null"), "0");
  assert.match(tryAs("1", `update public.push_subscriptions set show_details = true returning show_details`), /^ok:t/);
  assert.match(tryAs("1", "delete from public.push_subscriptions returning 1"), /^ok:1/); // member can remove own device
  owner("delete from public.push_subscriptions");
});
test("push: at most 10 active devices, a revoked one frees a slot", { skip }, () => {
  for (let i = 0; i < 10; i++) owner(reg(1, tok(String(i)), "android"));
  assert.throws(() => owner(reg(1, tok("z"), "android")), /too many/);
  owner("update public.push_subscriptions set revoked_at = now() where endpoint like '%0'");
  owner(reg(1, tok("z"), "android"));
  owner("delete from public.push_subscriptions");
});
test("push: purge removes old revoked and idle devices only", { skip }, () => {
  owner(reg(1, tok("a"), "ios")); owner(reg(1, tok("b"), "ios")); owner(reg(1, tok("c"), "ios"));
  owner(`update public.push_subscriptions set revoked_at = now() - interval '40 days' where endpoint like '%a'`);
  owner(`update public.push_subscriptions set last_seen_at = now() - interval '400 days' where endpoint like '%b'`);
  assert.equal(owner("select public.purge_push_subscriptions()"), "2");
  assert.equal(owner("select count(*) from public.push_subscriptions"), "1");
  owner("delete from public.push_subscriptions");
});
test("push: deleting the account removes devices", { skip }, () => {
  owner(`insert into auth.users (id, email) values ('${U(7)}', 'u7@example.invalid')`);
  owner(reg(7, tok("d"), "ios"));
  owner(`delete from auth.users where id = '${U(7)}'`);
  assert.equal(owner(`select count(*) from public.push_subscriptions where user_id = '${U(7)}'`), "0");
});

const H = "a".repeat(64);
test("push: the 10-device cap holds under 30 parallel registrations", { skip }, async () => {
  const { execFile } = await import("node:child_process");
  await Promise.all(Array.from({ length: 30 }, (_, i) => new Promise((res) =>
    execFile(join(bin, "psql"), [...args("t"), "-c", reg(1, tok("p" + i), "android")], opts, () => res()))));
  assert.equal(owner(`select count(*) from public.push_subscriptions where user_id = '${U(1)}' and revoked_at is null`), "10");
  owner("delete from public.push_subscriptions");
});

const bind = (uid, ch = "whatsapp", addr = "+972501234567") =>
  `insert into public.channel_bindings (user_id, channel, address) values ('${U(uid)}', '${ch}', '${addr}') returning id`;
const verified = (uid, ch, addr) =>
  `insert into public.channel_bindings (user_id, channel, address, verified_at, opted_in_at) values ('${U(uid)}', '${ch}', '${addr}', now(), now()) returning id`;
const clean = () => { owner("delete from public.channel_bindings"); owner("delete from public.channel_binding_events"); };

test("bindings: members cannot create, verify or delete a binding", { skip }, () => {
  assert.match(tryAs("1", bind("1")), /^refused/);
  const id = owner(verified("1", "whatsapp", "+972501234567"));
  assert.match(tryAs("1", `update public.channel_bindings set opted_out_at = null`), /^refused/);
  assert.equal(tryAs("1", `delete from public.channel_bindings returning 1`).startsWith("refused"), true);
  assert.equal(owner(`select count(*) from public.channel_bindings where id = '${id}'`), "1"); // STOP record cannot be erased
  clean();
});
test("bindings: owner reads own non-secret columns only; others see nothing", { skip }, () => {
  owner(`insert into public.channel_bindings (user_id, channel, address, code_hash) values ('${U(1)}','whatsapp','+972501234567','secrethash')`);
  assert.match(tryAs("1", "select * from public.channel_bindings"), /^refused:permission denied/);
  assert.match(tryAs("1", "select code_hash from public.channel_bindings"), /^refused/);
  assert.match(tryAs("1", "select count(*) from (select id, address from public.channel_bindings) s"), /^ok:1/);
  assert.match(tryAs("2", "select count(*) from (select id from public.channel_bindings) s"), /^ok:0/);
  clean();
});
test("bindings: lookup returns only verified, active, opted-in, recently confirmed numbers (recycled numbers)", { skip }, () => {
  const find = "select public.find_active_binding('whatsapp', '+972501234567')";
  owner(bind("1")); // pending
  assert.equal(owner(find), "");
  clean();
  const id = owner(verified("1", "whatsapp", "+972501234567"));
  assert.equal(owner(find), U(1));
  owner(`update public.channel_bindings set reconfirm_after = now() - interval '1 day' where id = '${id}'`);
  assert.equal(owner(find), "", "stale binding must not act");
  owner(`update public.channel_bindings set reconfirm_after = now() + interval '1 day', opted_out_at = now() where id = '${id}'`);
  assert.equal(owner(find), "", "STOP must stop it");
  owner(`update public.channel_bindings set opted_out_at = null, revoked_at = now(), revoked_reason = 'stop_reply' where id = '${id}'`);
  assert.equal(owner(find), "");
  assert.match(tryAs("1", find), /^refused/); // service-only
  clean();
});
test("bindings: a verified number belongs to one member; the new owner takes it over with proof", { skip }, () => {
  owner(verified("1", "whatsapp", "+972501234567"));
  assert.throws(() => owner(verified("2", "whatsapp", "+972501234567")), /duplicate key|channel_bindings_one_owner/);
  owner(verified("2", "sms_commands", "+972501234567")); // separate channel
  const pending = owner(`insert into public.channel_bindings (user_id, channel, address, code_hash, code_expires_at) values ('${U(2)}','whatsapp','+972501234567','h', now() + interval '1 hour') returning id`);
  owner(`select public.verify_channel_binding('${pending}', '${H}', 'v1')`);
  assert.equal(owner(`select count(*) from public.channel_bindings where user_id = '${U(1)}' and revoked_reason = 'number_reassigned'`), "1");
  assert.equal(owner("select public.find_active_binding('whatsapp', '+972501234567')"), U(2));
  assert.equal(owner(`select code_hash is null from public.channel_bindings where id = '${pending}'`), "t"); // code cleared
  assert.equal(owner("select count(*) from public.channel_binding_events where event in ('revoked','verified')"), "2");
  clean();
});
test("bindings: codes are throttled per number (3 per hour), whoever asks", { skip }, () => {
  const ask = (uid) => `select public.request_binding_code('${U(uid)}', 'whatsapp', '+972501234567', '${H}', 'ch')`;
  owner(ask(1)); owner(ask(1)); owner(ask(2));
  assert.throws(() => owner(ask(3)), /too many codes/);
  assert.equal(owner("select count(*) from public.channel_bindings where code_hash = 'ch'"), "2"); // user 1 re-used its pending row
  clean();
});
test("bindings: event detail cannot carry free text or a number", { skip }, () => {
  assert.throws(() => owner(`insert into public.channel_binding_events (channel, address_hash, event, detail) values ('whatsapp','${H}','refused','+972501234567')`), /check/);
  assert.throws(() => owner(`insert into public.channel_binding_events (channel, address_hash, event, detail) values ('whatsapp','${H}','refused','hello there')`), /check/);
});
test("bindings: verified requires recorded consent; bad numbers and channels are refused", { skip }, () => {
  assert.throws(() => owner(`insert into public.channel_bindings (user_id, channel, address, verified_at) values ('${U(1)}','whatsapp','+12125550123', now())`), /binding_verified_has_consent/);
  assert.throws(() => owner(bind("1", "whatsapp", "0501234567")), /check/);
  assert.throws(() => owner(bind("1", "telegram", "+972501234567")), /check/);
});
test("bindings: at most 3 pending at once", { skip }, () => {
  for (const n of ["+12125550101", "+12125550102", "+12125550103"]) owner(bind("1", "whatsapp", n));
  assert.throws(() => owner(bind("1", "whatsapp", "+12125550104")), /too many pending/);
  clean();
});
test("bindings: unlink writes the event first; account deletion removes bindings and keeps only a hash", { skip }, () => {
  const id = owner(verified("1", "whatsapp", "+972501234567"));
  assert.equal(owner(`select public.unlink_channel_binding('${U(2)}', '${id}', '${H}')`), "f"); // not yours
  assert.equal(owner(`select public.unlink_channel_binding('${U(1)}', '${id}', '${H}')`), "t");
  assert.equal(owner("select count(*) from public.channel_binding_events where event = 'unlinked'"), "1");
  owner(verified("3", "whatsapp", "+972501234568"));
  owner(`insert into public.channel_binding_events (user_id, channel, address_hash, event) values ('${U(3)}','whatsapp','${H}','opt_in')`);
  owner(`delete from auth.users where id = '${U(3)}'`);
  assert.equal(owner(`select count(*) from public.channel_bindings where user_id = '${U(3)}'`), "0");
  assert.equal(owner(`select count(*) from public.channel_binding_events where user_id is null`), "1");
  assert.match(tryAs("1", "select count(*) from public.channel_binding_events"), /refused/);
  assert.throws(() => owner(`insert into public.channel_binding_events (channel, address_hash, event) values ('whatsapp','+972501234567','opt_in')`), /check/);
  owner(`update public.channel_binding_events set created_at = now() - interval '800 days'`);
  assert.equal(owner("select public.purge_channel_binding_events()"), "2"); // the unlink and the opt-in event
  clean();
});
test("rollback removes everything and re-runs", { skip }, () => {
  file(join(REPO, "docs/operations/rollbacks/0084-0085-rollback.sql"));
  assert.equal(owner("select count(*) from pg_tables where tablename in ('push_subscriptions','channel_bindings','channel_binding_events')"), "0");
  assert.equal(owner("select count(*) from pg_proc where proname in ('register_push_device','find_active_binding','verify_channel_binding','unlink_channel_binding','request_binding_code','purge_channel_binding_events','purge_push_subscriptions')"), "0");
  file(join(REPO, "docs/operations/rollbacks/0084-0085-rollback.sql"));
});
