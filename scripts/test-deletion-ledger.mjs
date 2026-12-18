// Run with node --test scripts/test-deletion-ledger.mjs. Synthetic data; no network, no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./test-account-privacy.mjs";
import { reconcile, parseLedgerSource, importLedger, toIso } from "./reconcile-deleted-accounts.mjs";

const ID = "11111111-2222-4333-8444-555555555555";

function fakeStorage({ uploadError = null } = {}) {
  const files = new Map();
  const log = [];
  return {
    files,
    log,
    storage: {
      from: (bucket) => ({
        upload: async (path, blob, opts) => {
          log.push(`upload:${bucket}:${path}:${opts.upsert ? "upsert" : "new"}`);
          if (uploadError) return { error: uploadError };
          if (files.has(path) && !opts.upsert) return { error: { message: "The resource already exists", statusCode: "409" } };
          files.set(path, await blob.text());
          return { error: null };
        },
        download: async (path) => (files.has(path) ? { data: new Blob([files.get(path)]), error: null } : { data: null, error: { message: "not found" } }),
        remove: async (paths) => (paths.forEach((p) => files.delete(p)), { error: null }),
      }),
    },
  };
}
const lib = () => load("../src/lib/deletion-ledger.ts", {}, { Blob, console: { error() {} } });

test("an entry holds only the id and two timestamps: no name, email or profile data", async () => {
  const s = fakeStorage();
  assert.equal(await lib().recordDeletionIntent(s, ID), true);
  const entry = JSON.parse(s.files.get(ID + ".json"));
  assert.equal(JSON.stringify(Object.keys(entry).sort()), JSON.stringify(["completed_at", "id", "started_at", "v"]));
  assert.equal(entry.completed_at, null);
});

test("an id that is not a UUID is refused, so no stray file name can be written", async () => {
  const s = fakeStorage();
  assert.equal(await lib().recordDeletionIntent(s, "../other"), false);
  assert.equal(s.log.length, 0);
});

test("a failed write reports false, so the caller must not delete the account", async () => {
  const s = fakeStorage({ uploadError: { message: "bucket not found", statusCode: "404" } });
  assert.equal(await lib().recordDeletionIntent(s, ID), false);
});

test("a retry keeps the original start time (the entry already exists)", async () => {
  const s = fakeStorage();
  const l = lib();
  assert.equal(await l.recordDeletionIntent(s, ID), true);
  const first = s.files.get(ID + ".json");
  assert.equal(await l.recordDeletionIntent(s, ID), true);
  assert.equal(s.files.get(ID + ".json"), first);
});

test("completing keeps the start time and sets the completion time; withdrawing never removes a completed entry", async () => {
  const s = fakeStorage();
  const l = lib();
  await l.recordDeletionIntent(s, ID);
  const started = JSON.parse(s.files.get(ID + ".json")).started_at;
  assert.equal(await l.markDeletionCompleted(s, ID), true);
  const done = JSON.parse(s.files.get(ID + ".json"));
  assert.equal(done.started_at, started);
  assert.ok(done.completed_at);
  assert.equal(await l.withdrawDeletionIntent(s, ID), false);
  assert.ok(s.files.has(ID + ".json"));
});

test("withdrawing removes an entry that never completed", async () => {
  const s = fakeStorage();
  const l = lib();
  await l.recordDeletionIntent(s, ID);
  assert.equal(await l.withdrawDeletionIntent(s, ID), true);
  assert.equal(s.files.has(ID + ".json"), false);
});

// ── The reconciliation classifier, against a stubbed HTTP surface ──────
function stubHttp({ entries, accounts }) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    calls.push(`${init.method ?? "GET"} ${u.pathname}`);
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
    if (u.pathname.startsWith("/storage/v1/object/list/")) return json(Object.keys(entries).map((name) => ({ name })));
    if (u.pathname.startsWith("/storage/v1/object/deleted-account-ledger/")) {
      const name = decodeURIComponent(u.pathname.split("/").pop());
      if (init.method === "PUT") { entries[name] = JSON.parse(init.body); return json({}); }
      return entries[name] ? json(entries[name]) : json({}, 404);
    }
    if (u.pathname.startsWith("/auth/v1/admin/users/")) {
      const id = u.pathname.split("/").pop();
      if (init.method === "DELETE") { delete accounts[id]; return json({}); }
      return accounts[id] ? json({ id, created_at: accounts[id] }) : json({ error_code: "user_not_found" }, 404);
    }
    if (u.pathname.startsWith("/rest/v1/profile_photos")) return json([]);
    return json({}, 500);
  };
  return { calls, restore: () => (globalThis.fetch = original) };
}
const ent = (id, started, completed) => ({ v: 1, id, started_at: started, completed_at: completed });
const A = "aaaaaaaa-2222-4333-8444-555555555551", B = "bbbbbbbb-2222-4333-8444-555555555552", C = "cccccccc-2222-4333-8444-555555555553", D = "dddddddd-2222-4333-8444-555555555554";

test("reconcile classifies revived, interrupted, newer-account and absent correctly, and a dry run removes nothing", async () => {
  const entries = {
    [`${A}.json`]: ent(A, "2026-12-10T00:00:00Z", "2026-12-10T00:00:05Z"),
    [`${B}.json`]: ent(B, "2026-12-10T00:00:00Z", null),
    [`${C}.json`]: ent(C, "2026-12-10T00:00:00Z", "2026-12-10T00:00:05Z"),
    [`${D}.json`]: ent(D, "2026-12-10T00:00:00Z", "2026-12-10T00:00:05Z"),
  };
  const accounts = { [A]: "2026-11-01T00:00:00Z", [B]: "2026-11-01T00:00:00Z", [C]: "2026-12-11T00:00:00Z" };
  const http = stubHttp({ entries, accounts });
  try {
    const res = await reconcile({ url: "http://127.0.0.1:1", key: "k", log: () => {} });
    const by = Object.fromEntries(res.entries.map((e) => [e.id, e.status]));
    assert.deepEqual(by, { [A]: "revived", [B]: "interrupted", [C]: "newer_account_kept", [D]: "absent" });
    assert.equal(http.calls.some((c) => c.startsWith("DELETE")), false);
    assert.ok(accounts[A] && accounts[B] && accounts[C]);
  } finally { http.restore(); }
});

test("apply removes only revived accounts; interrupted ones need the extra flag; a newer account is never touched", async () => {
  const entries = {
    [`${A}.json`]: ent(A, "2026-12-10T00:00:00Z", "2026-12-10T00:00:05Z"),
    [`${B}.json`]: ent(B, "2026-12-10T00:00:00Z", null),
    [`${C}.json`]: ent(C, "2026-12-10T00:00:00Z", "2026-12-10T00:00:05Z"),
  };
  const accounts = { [A]: "2026-11-01T00:00:00Z", [B]: "2026-11-01T00:00:00Z", [C]: "2026-12-11T00:00:00Z" };
  const http = stubHttp({ entries, accounts });
  try {
    await reconcile({ url: "http://127.0.0.1:1", key: "k", apply: true, log: () => {} });
    assert.equal(A in accounts, false);
    assert.equal(B in accounts, true, "an interrupted deletion is not completed without the flag");
    assert.equal(C in accounts, true, "a legitimate newer account is never removed");
    await reconcile({ url: "http://127.0.0.1:1", key: "k", apply: true, completeInterrupted: true, log: () => {} });
    assert.equal(B in accounts, false);
    assert.ok(entries[`${B}.json`].completed_at, "the interrupted entry is marked complete");
    assert.equal(C in accounts, true);
  } finally { http.restore(); }
});

test("apply refuses to remove more accounts than the limit, and removes none", async () => {
  const entries = {
    [`${A}.json`]: ent(A, "2026-12-10T00:00:00Z", "2026-12-10T00:00:05Z"),
    [`${B}.json`]: ent(B, "2026-12-10T00:00:00Z", "2026-12-10T00:00:05Z"),
  };
  const accounts = { [A]: "2026-11-01T00:00:00Z", [B]: "2026-11-01T00:00:00Z" };
  const http = stubHttp({ entries, accounts });
  try {
    const res = await reconcile({ url: "http://127.0.0.1:1", key: "k", apply: true, max: 1, log: () => {} });
    assert.equal(res.refused, true);
    assert.ok(A in accounts && B in accounts);
  } finally { http.restore(); }
});

test("a malformed ledger file is reported and never acted on", async () => {
  const entries = { [`${A}.json`]: { v: 1, id: B, started_at: "2026-12-10T00:00:00Z", completed_at: "2026-12-10T00:00:05Z" } };
  const accounts = { [A]: "2026-11-01T00:00:00Z", [B]: "2026-11-01T00:00:00Z" };
  const http = stubHttp({ entries, accounts });
  try {
    const res = await reconcile({ url: "http://127.0.0.1:1", key: "k", apply: true, log: () => {} });
    assert.equal(res.entries[0].status, "invalid_entry");
    assert.ok(A in accounts && B in accounts);
  } finally { http.restore(); }
});

test("an unexpected answer from the account lookup stops the run instead of guessing", async () => {
  const entries = { [`${A}.json`]: ent(A, "2026-12-10T00:00:00Z", "2026-12-10T00:00:05Z") };
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    if (u.pathname.startsWith("/storage/v1/object/list/")) return new Response(JSON.stringify([{ name: `${A}.json` }]));
    if (u.pathname.startsWith("/storage/v1/object/deleted-account-ledger/")) return new Response(JSON.stringify(entries[`${A}.json`]));
    return new Response("{}", { status: 503 });
  };
  try {
    await assert.rejects(reconcile({ url: "http://127.0.0.1:1", key: "k", apply: true, log: () => {} }), /HTTP 503/);
  } finally { globalThis.fetch = original; }
});

test("an export and a database listing both rebuild entries; interrupted and completed stay distinguishable", () => {
  const fromJson = parseLedgerSource(JSON.stringify({ entries: [
    { id: A, started_at: "2026-12-10T00:00:00Z", completed_at: "2026-12-10T00:00:05Z" },
    { id: B, started_at: "2026-12-10T00:00:00Z", completed_at: null },
    { id: "not-a-uuid", started_at: "2026-12-10T00:00:00Z", completed_at: null },
  ] }));
  assert.equal(fromJson.length, 2);
  assert.ok(fromJson[0].completed_at && fromJson[1].completed_at === null);
  const fromDb = parseLedgerSource([
    `${A}.json|2026-12-10 00:00:00.100000+00|2026-12-10 00:00:05.300000+00`,
    `${B}.json|2026-12-10 00:00:00.100000+00|2026-12-10 00:00:00.100000+00`,
    "junk|x|y",
  ].join("\n"));
  assert.equal(fromDb.length, 2);
  assert.ok(fromDb[0].completed_at, "rewritten entry reads as completed");
  assert.equal(fromDb[1].completed_at, null, "never-rewritten entry reads as interrupted");
  assert.equal(toIso("2026-12-10 00:00:00+00"), "2026-12-10T00:00:00.000Z");
});

test("import creates missing entries and never overwrites an existing one", async () => {
  const stored = new Map([[`${B}.json`, "existing"]]);
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop());
    if (stored.has(name)) return new Response("{}", { status: 409 });
    stored.set(name, init.body);
    return new Response("{}", { status: 200 });
  };
  try {
    const text = JSON.stringify({ entries: [
      { id: A, started_at: "2026-12-10T00:00:00Z", completed_at: "2026-12-10T00:00:05Z" },
      { id: B, started_at: "2026-12-10T00:00:00Z", completed_at: null },
    ] });
    const res = await importLedger({ url: "http://127.0.0.1:1", key: "k", text, log: () => {} });
    assert.deepEqual([res.created, res.kept], [1, 1]);
    assert.equal(stored.get(`${B}.json`), "existing");
    assert.ok(JSON.parse(stored.get(`${A}.json`)).completed_at);
  } finally { globalThis.fetch = original; }
});
