// LOCAL TEST STAND-IN for Supabase: migration 0064 running for real in an in-memory Postgres (PGlite), behind just enough
// of the Auth and REST surface for the Learning Center pages and routes. Synthetic accounts only; nothing leaves this machine.
// Member requests run as the `authenticated` role with the caller's id, so row-level security and the gate are the real ones.
// NOT a Supabase emulator: JWT checking, PostgREST's full grammar and true parallel connections are not reproduced.
// Run with PGLITE_DIR set: node scripts/e2e/supabase-bridge.mjs [port]
import http from "node:http";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(path.join(process.env.PGLITE_DIR, "x.js"));
const { PGlite } = await import(pathToFileURL(require.resolve("@electric-sql/pglite")).href);
const root = new URL("../../", import.meta.url);
const MIGRATION = readFileSync(new URL("supabase/migrations/0064_learning_center_foundations.sql", root), "utf8");
// The same stand-ins the database tests use, read from that file so the two cannot drift.
const testSrc = readFileSync(new URL("scripts/test-learning-center-db.mjs", root), "utf8");

export const ACCOUNTS = {
  "token-a": { id: "00000000-0000-0000-0000-00000000000a" },
  "token-b": { id: "00000000-0000-0000-0000-00000000000b" },
  "token-suspended": { id: "00000000-0000-0000-0000-00000000000c" },
  "token-unconfirmed": { id: "00000000-0000-0000-0000-00000000000d" },
};
const [A, B, S, U] = Object.values(ACCOUNTS).map((a) => a.id);
const ids = { A, B, S, U };
const STUBS = testSrc.match(/const STUBS = `([\s\S]*?)`;/)[1].replace(/\$\{([ABSU])\}/g, (_, k) => ids[k]);

const db = new PGlite();
await db.exec(STUBS);
await db.exec(MIGRATION);
// Today's Learning choices (0076), which My Learning reads.
await db.exec(readFileSync(new URL("supabase/migrations/0076_learning_program_choices.sql", root), "utf8"));
// Personal plans (0089, unapplied in production): loaded here only, into the throwaway database.
await db.exec(readFileSync(new URL("supabase/migrations/0089_learning_plans.sql", root), "utf8"));
await db.exec("update private.feature_flags set enabled = true");

let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));
/** Run as a signed-in member (role and JWT subject), or as the database owner when uid is null. */
const run = (uid, sql, params) => serial(async () => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? ""]);
  if (uid) await db.exec("set role authenticated");
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role"); }
});

const COLUMNS = {
  learning_plans: ["id", "user_id", "title", "subject", "level", "language", "format", "sessions_per_week", "minutes_per_session", "goal", "start_date", "status", "created_at", "updated_at"],
  learning_plan_items: ["id", "plan_id", "user_id", "position", "item_key", "note", "done_at", "created_at", "updated_at"],
  shelf_items: ["id", "user_id", "item_key", "kind", "status", "note", "created_at", "updated_at"],
  learning_programs: ["id", "hidden_programs", "today_visible", "created_at", "updated_at"],
  learning_settings: ["id", "timezone", "location", "week_starts_on", "created_at", "updated_at"],
};
const RPC = {
  learning_plan_save: ["p_id", "p_plan"], learning_plan_set_status: ["p_id", "p_status"], learning_plan_set_done: ["p_item", "p_done"],
  learning_shelf_add: ["p_key", "p_status", "p_note"], learning_shelf_update: ["p_id", "p_status", "p_note"],
  learning_programs_save: ["p_hidden", "p_visible"],
  learning_settings_save: ["p_timezone", "p_location", "p_week_starts_on"], learning_export: [], learning_delete_all: [],
};

/** Faults a test can switch on: {match: part of "METHOD path", mode: "500" | "drop" | "slow" | "missing", ms, times}. */
let faults = [];
const log = [];
const body = (req) => new Promise((done) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => done(s ? JSON.parse(s) : {})); });

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const send = (code, data) => {
    const range = Array.isArray(data) ? `0-${Math.max(data.length - 1, 0)}/${data.length}` : "*/0";
    res.writeHead(code, { "content-type": "application/json", "content-range": range });
    res.end(req.method === "HEAD" || code === 204 ? undefined : JSON.stringify(data));
  };
  const single = (req.headers.accept ?? "").includes("pgrst.object");
  const one = (rows) => (rows[0] ? send(200, rows[0]) : send(406, { code: "PGRST116", message: "no rows", details: "Results contain 0 rows" }));
  try {
    // Test control, not part of Supabase.
    if (url.pathname === "/__ctl/faults") { faults = (await body(req)).faults ?? []; return send(200, faults); }
    if (url.pathname === "/__ctl/sql") { const b = await body(req); return send(200, await run(null, b.sql, b.params ?? [])); }
    if (url.pathname === "/__ctl/reset") {
      faults = []; log.length = 0;
      await run(null, "delete from public.shelf_items");
      await run(null, "delete from public.learning_settings");
      await run(null, "delete from public.learning_programs");
      await run(null, "delete from public.learning_plans");
      await run(null, "update private.feature_flags set enabled = true");
      return send(200, {});
    }
    if (url.pathname === "/__ctl/log") return send(200, log);

    const token = (req.headers.authorization ?? "").replace("Bearer ", "");
    const account = ACCOUNTS[token];
    if (url.pathname === "/auth/v1/user") {
      if (!account) return send(401, { message: "no session" });
      return send(200, { id: account.id, aud: "authenticated", role: "authenticated", email: `${token}@example.com`, app_metadata: {}, user_metadata: {}, identities: [], created_at: "2026-01-01T00:00:00Z" });
    }
    const line = `${req.method} ${url.pathname}`;
    log.push(line);
    const fault = faults.find((f) => line.includes(f.match) && (f.times ?? 1) > 0);
    if (fault) {
      fault.times = (fault.times ?? 1) - 1;
      if (fault.mode === "drop") return req.socket.destroy();
      // What PostgREST answers for a table that does not exist (before the migration).
      if (fault.mode === "missing") return send(404, { code: "PGRST205", message: "Could not find the table in the schema cache" });
      if (fault.mode === "500") return send(500, { code: "XX000", message: "injected failure" });
      await new Promise((r) => setTimeout(r, fault.ms ?? 1500));
    }

    const name = url.pathname.replace("/rest/v1/", "");
    if (name.startsWith("rpc/")) {
      const fn = name.slice(4);
      if (!(fn in RPC)) return send(200, []);
      if (!account) return send(401, { code: "28000", message: "unauthenticated" });
      const args = await body(req);
      const given = RPC[fn].filter((p) => args[p] !== undefined);
      const list = given.map((p, i) => `${p} => $${i + 1}`).join(", ");
      const rows = await run(account.id, `select public.${fn}(${list}) as r`, given.map((p) => args[p]));
      return send(200, rows[0].r === "" ? null : rows[0].r);
    }
    if (name === "age_confirmations") {
      const rows = await run(null, "select user_id from public.age_confirmations where user_id = $1", [account?.id ?? A]);
      return single ? one(rows) : send(200, rows);
    }
    // The layout's suspension lookup: the signed-in account's own row.
    if (name === "profiles" && req.method === "GET" && account) {
      const rows = await run(null, "select false as is_admin, suspended from public.profiles where id = $1", [account.id]);
      return single ? one(rows) : send(200, rows);
    }
    if (!(name in COLUMNS)) return send(200, single ? null : []);
    if (!account) return send(401, { code: "42501", message: "permission denied" });

    const where = [], params = [];
    for (const [k, v] of url.searchParams) {
      const m = v.match(/^eq\.(.*)$/);
      if (m && COLUMNS[name].includes(k)) { params.push(m[1]); where.push(`${k} = $${params.length}`); }
    }
    const clause = where.length ? ` where ${where.join(" and ")}` : "";
    if (req.method === "DELETE") { await run(account.id, `delete from public.${name}${clause}`, params); return send(204, null); }
    // Direct writes must be refused by the grants, as they would be in the real database.
    if (req.method === "POST") { await run(account.id, `insert into public.${name} default values`); return send(201, []); }
    if (req.method === "PATCH") { await run(account.id, `update public.${name} set updated_at = now()${clause}`, params); return send(200, []); }
    const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim()).filter((c) => c === "*" || COLUMNS[name].includes(c));
    const [col, dir] = (url.searchParams.get("order") ?? "").split(".");
    const order = COLUMNS[name].includes(col) ? ` order by ${col} ${dir === "desc" ? "desc" : "asc"}` : "";
    const limit = Number(url.searchParams.get("limit")) || 1000;
    // PostgREST sends a date as YYYY-MM-DD; PGlite would hand back a full timestamp.
    const list = (cols.includes("*") ? cols : cols.map((c) => (c === "start_date" ? "start_date::text as start_date" : c))).join(", ");
    const rows = await run(account.id, `select ${list} from public.${name}${clause}${order} limit ${limit}`, params);
    return single ? one(rows) : send(200, rows);
  } catch (e) {
    const code = e.code ?? "XX000";
    send(code === "42501" ? 403 : 400, { code, message: e.message });
  }
}).listen(Number(process.argv[2] ?? 54998), "127.0.0.1", () => console.log("bridge ready"));
