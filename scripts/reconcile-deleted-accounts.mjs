// After a database restore: remove again any account that the deleted-account ledger says was deleted.
// See docs/operations/restore-reconciliation.md. Only ever acts with --apply; the default is a read-only report.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/reconcile-deleted-accounts.mjs [options]
//     --apply                 actually remove the accounts classified "revived" (default: report only)
//     --complete-interrupted  with --apply, also finish deletions that were started but never completed
//     --max N                 refuse to remove more than N accounts in one run (default 25)
//     --export FILE           write the ledger (ids and timestamps only) to FILE as JSON, then stop
//     --import FILE           rebuild MISSING ledger entries from an export (JSON) or from the database listing
//                             "name|created_at|updated_at" lines taken from a backup; never overwrites an entry
//
// The ledger is the private Storage bucket "deleted-account-ledger" (migration 0073). It holds ids and timestamps
// only. This script prints ids and statuses, never names, emails, keys or tokens.
//
// Classification of each ledger entry, by looking the id up among the current login accounts:
//   absent              no such account: nothing to do (the normal case)
//   revived             the account exists, its deletion had completed, and it was created BEFORE the deletion
//                       began: a restore brought it back. Removed with --apply.
//   interrupted         the account exists and the deletion never completed. Reported; removed only with
//                       --complete-interrupted, because the member may have changed their mind.
//   newer_account_kept  the account exists but was created AFTER the ledger entry's start time: a legitimate
//                       account that merely collides with the entry. Never removed.
//   invalid_entry       the ledger file is malformed or its name does not match its id. Reported, never acted on.
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";

const BUCKET = "deleted-account-ledger";
const PHOTOS = "profile-photos";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An ISO time from a JSON value or a psql timestamp such as "2026-12-18 06:06:05.123456+00". Null if unusable. */
export function toIso(value) {
  if (typeof value !== "string") return null;
  let v = value.trim().replace(" ", "T");
  if (/[+-]\d\d$/.test(v)) v += ":00";
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** Parses an export (JSON) or database-listing lines into ledger entries. Entries that cannot be trusted are dropped. */
export function parseLedgerSource(text) {
  const entries = [];
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (trimmed.startsWith("{")) {
    for (const e of JSON.parse(trimmed).entries ?? []) {
      const started = toIso(e.started_at);
      if (UUID.test(e.id ?? "") && started) entries.push({ v: 1, id: e.id.toLowerCase(), started_at: started, completed_at: e.completed_at ? toIso(e.completed_at) : null });
    }
    return entries;
  }
  for (const line of trimmed.split(/\r?\n/)) {
    const [name, created, updated] = line.split("|");
    const id = (name ?? "").replace(/\.json$/, "").toLowerCase();
    const started = toIso(created), touched = toIso(updated);
    if (!UUID.test(id) || !started) continue;
    // An entry is written once (created) and rewritten when the deletion completes (updated later). If it was never
    // rewritten it is treated as interrupted, which is the safe reading: it is reported and never removed automatically.
    entries.push({ v: 1, id, started_at: started, completed_at: touched && Date.parse(touched) > Date.parse(started) ? touched : null });
  }
  return entries;
}

/** Re-creates ledger entries that are missing from the bucket (after the bucket was lost or rebuilt). */
export async function importLedger({ url, key, text, log = console.log }) {
  const entries = parseLedgerSource(text);
  let created = 0, kept = 0;
  for (const e of entries) {
    const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${e.id}.json`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify(e),
    });
    if (res.ok) created++;
    else if (res.status === 409 || res.status === 400) kept++; // already there: never overwritten
    else throw new Error(`could not import ${e.id}: HTTP ${res.status}`);
  }
  log(`import: ${entries.length} usable entries, ${created} created, ${kept} already present`);
  return { created, kept, total: entries.length };
}

export async function reconcile({ url, key, apply = false, completeInterrupted = false, max = 25, log = console.log }) {
  const call = async (path, init = {}) => {
    const res = await fetch(url + path, {
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      ...init,
      headers: { apikey: key, Authorization: "Bearer " + key, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    });
    return res;
  };

  const entries = [];
  let offset = 0;
  for (;;) {
    const res = await call(`/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      body: JSON.stringify({ prefix: "", limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!res.ok) throw new Error(`could not list the ledger: HTTP ${res.status}`);
    const page = await res.json();
    for (const f of page) entries.push(f.name);
    if (page.length < 1000) break;
    offset += page.length;
  }

  const results = [];
  for (const name of entries) {
    const res = await call(`/storage/v1/object/${BUCKET}/${encodeURIComponent(name)}`);
    let entry = null;
    if (res.ok) {
      try { entry = await res.json(); } catch { entry = null; }
    }
    const valid = entry && entry.v === 1 && UUID.test(entry.id ?? "") && `${entry.id}.json` === name
      && !Number.isNaN(Date.parse(entry.started_at))
      && (entry.completed_at === null || !Number.isNaN(Date.parse(entry.completed_at)));
    if (!valid) { results.push({ name, id: name.replace(/\.json$/, ""), status: "invalid_entry" }); continue; }

    const who = await call(`/auth/v1/admin/users/${entry.id}`);
    if (who.status === 404) { results.push({ ...entry, status: "absent" }); continue; }
    if (!who.ok) throw new Error(`could not look up an account: HTTP ${who.status}`); // never guess
    const account = await who.json();
    let status;
    if (Date.parse(account.created_at) > Date.parse(entry.started_at)) status = "newer_account_kept";
    else if (entry.completed_at) status = "revived";
    else status = "interrupted";
    results.push({ ...entry, status });
  }

  return { entries: results, ...(await finish(results, { apply, completeInterrupted, max, log, call })) };
}

async function finish(results, { apply, completeInterrupted, max, log, call }) {
  const count = (s) => results.filter((r) => r.status === s).length;
  log(`ledger entries: ${results.length}`);
  for (const s of ["absent", "revived", "interrupted", "newer_account_kept", "invalid_entry"]) log(`  ${s}: ${count(s)}`);
  for (const r of results.filter((x) => x.status !== "absent")) log(`  ${r.status}  ${r.id}`);

  const targets = results.filter((r) => r.status === "revived" || (completeInterrupted && r.status === "interrupted"));
  const removed = [];
  if (!apply) {
    if (targets.length) log(`DRY RUN: ${targets.length} account(s) would be removed. Re-run with --apply to remove them.`);
    return { applied: false, removed, refused: false };
  }
  if (targets.length > max) {
    log(`REFUSED: ${targets.length} accounts match, more than the limit of ${max}. Nothing was removed. Check the ledger and the restore, then raise --max if it is right.`);
    return { applied: true, removed, refused: true };
  }
  for (const r of targets) {
    const photos = await call(`/rest/v1/profile_photos?id=eq.${r.id}&select=storage_path`);
    const paths = photos.ok ? (await photos.json()).map((p) => p.storage_path).filter(Boolean) : [];
    const del = await call(`/auth/v1/admin/users/${r.id}`, { method: "DELETE" });
    if (!del.ok && del.status !== 404) throw new Error(`could not remove account ${r.id}: HTTP ${del.status}`);
    if (paths.length) await call(`/storage/v1/object/${PHOTOS}`, { method: "DELETE", body: JSON.stringify({ prefixes: paths }) });
    if (!r.completed_at) {
      await call(`/storage/v1/object/${BUCKET}/${r.id}.json`, {
        method: "PUT",
        body: JSON.stringify({ v: 1, id: r.id, started_at: r.started_at, completed_at: new Date().toISOString() }),
      });
    }
    removed.push(r.id);
    log(`removed ${r.id}`);
  }
  return { applied: true, removed, refused: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const flag = (n) => args.includes(n);
  const val = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) { console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."); process.exit(2); }
  const max = Number(val("--max", 25));
  if (!Number.isInteger(max) || max < 0) { console.error("--max must be a whole number."); process.exit(2); }
  try {
    if (flag("--import")) {
      const { readFileSync } = await import("node:fs");
      await importLedger({ url, key, text: readFileSync(val("--import"), "utf8") });
    } else if (flag("--export")) {
      const file = val("--export");
      const rows = [];
      const res = await reconcile({ url, key, apply: false, log: () => {} });
      for (const e of res.entries.filter((x) => x.status !== "invalid_entry")) rows.push({ id: e.id, started_at: e.started_at ?? null, completed_at: e.completed_at ?? null });
      writeFileSync(file, JSON.stringify({ exported_at: new Date().toISOString(), entries: rows }, null, 1));
      console.log(`exported ${rows.length} ledger entries (ids and timestamps only) to ${file}`);
    } else {
      const res = await reconcile({ url, key, apply: flag("--apply"), completeInterrupted: flag("--complete-interrupted"), max });
      process.exit(res.refused ? 3 : 0);
    }
  } catch (e) {
    console.error("Stopped: " + e.message);
    process.exit(1);
  }
}
