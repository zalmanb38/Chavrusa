// Outcomes of the scheduling writes (src/lib/session-actions.ts), against an
// in-memory database with failure injection.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeDb, loadTsx } from "./component-harness.mjs";

const { updateSession, proposeSession, committedByMe } = loadTsx("lib/session-actions.ts", {});

const base = () => ({
  id: "s1", connect_request_id: "c1", proposed_by: "other", status: "proposed",
  scheduled_at: "2027-01-10T19:00:00.000Z", created_at: "2026-12-17T11:00:00.000Z",
  updated_at: "2026-12-17T11:00:00.000Z",
});
const seen = (db) => ({ ...db.rows[0] });
const counter = { scheduled_at: "2027-01-12T19:00:00.000Z", proposed_by: "me", status: "proposed" };

test("saved write: ok, filtered to the version the screen showed", async () => {
  const db = fakeDb([base()]);
  assert.equal(await updateSession(db.client, seen(db), "me", "counter", counter), "ok");
  assert.equal(db.rows[0].proposed_by, "me");
});

test("error response: error, nothing changed", async () => {
  const db = fakeDb([base()]);
  db.failWrite = "error";
  assert.equal(await updateSession(db.client, seen(db), "me", "confirm", { status: "confirmed" }), "error");
  assert.equal(db.rows[0].status, "proposed");
});

test("request lost before commit: error (row unchanged), so a retry is safe", async () => {
  const db = fakeDb([base()]);
  db.failWrite = "throw";
  assert.equal(await updateSession(db.client, seen(db), "me", "counter", counter), "error");
});

test("commit then lost response: recovered, for confirm, counter and cancel", async () => {
  for (const [action, patch, who] of [
    ["confirm", { status: "confirmed" }, "me"],
    ["counter", counter, "me"],
    ["cancel", { status: "cancelled" }, "me"],
  ]) {
    const db = fakeDb([base()]);
    db.failWrite = "commit-then-throw";
    assert.equal(await updateSession(db.client, seen(db), who, action, patch), "recovered", action);
  }
});

test("someone else changed it first: stale, never overwritten", async () => {
  const db = fakeDb([base()]);
  const shown = seen(db);
  Object.assign(db.rows[0], { status: "cancelled", updated_at: "2026-12-17T11:30:00.000Z" });
  assert.equal(await updateSession(db.client, shown, "me", "confirm", { status: "confirmed" }), "stale");
  assert.equal(db.rows[0].status, "cancelled");
});

test("a different counter by the other person is stale, not recovered", async () => {
  const db = fakeDb([base()]);
  const shown = seen(db);
  Object.assign(db.rows[0], { proposed_by: "other", scheduled_at: "2027-01-20T19:00:00.000Z", updated_at: "2026-12-17T11:30:00.000Z" });
  assert.equal(await updateSession(db.client, shown, "me", "counter", counter), "stale");
});

test("lost response and failed re-read: unknown", async () => {
  const db = fakeDb([base()]);
  db.failWrite = "commit-then-throw";
  db.failRead = "throw";
  assert.equal(await updateSession(db.client, seen(db), "me", "counter", counter, 0), "unknown");
  db.failRead = "error";
  db.failWrite = "throw";
  assert.equal(await updateSession(db.client, seen(db), "me", "counter", counter, 0), "unknown");
});

test("you cannot confirm or counter your own proposal", async () => {
  const db = fakeDb([{ ...base(), proposed_by: "me" }]);
  assert.equal(await updateSession(db.client, seen(db), "me", "confirm", { status: "confirmed" }), "stale");
  assert.equal(db.rows[0].status, "proposed");
});

test("committedByMe requires a newer version and the intended end state", () => {
  const s = { updated_at: "v1", proposed_by: "other", scheduled_at: "2027-01-10T19:00:00.000Z" };
  const r = { id: "s1", status: "confirmed", proposed_by: "other", scheduled_at: "2027-01-10T19:00:00Z", updated_at: "v2" };
  assert.equal(committedByMe(r, s, "me", "confirm", {}), true);
  assert.equal(committedByMe({ ...r, updated_at: "v1" }, s, "me", "confirm", {}), false);
  assert.equal(committedByMe({ ...r, status: "cancelled" }, s, "me", "confirm", {}), false);
});

test("proposal: saved, error, and lost-response recovery without a duplicate", async () => {
  const input = { connectRequestId: "c1", currentUserId: "me", iso: "2027-01-10T19:00:00.000Z", note: "" };
  let db = fakeDb([]);
  assert.equal((await proposeSession(db.client, input)).outcome, "ok");
  db = fakeDb([]);
  db.failWrite = "error";
  assert.deepEqual({ ...(await proposeSession(db.client, input)) }, { outcome: "error" });
  db = fakeDb([]);
  db.failWrite = "commit-then-throw";
  const r = await proposeSession(db.client, input);
  assert.equal(r.outcome, "recovered");
  assert.equal(r.id, db.rows[0].id);
  assert.equal(db.rows.length, 1);
  db = fakeDb([]);
  db.failWrite = "throw";
  assert.equal((await proposeSession(db.client, input)).outcome, "error");
  assert.equal(db.rows.length, 0);
});

test("a failed re-read is retried before the outcome is unknown", async () => {
  const db = fakeDb([base()]);
  db.failWrite = "commit-then-throw";
  let n = 0;
  const real = db.client.from;
  db.client.from = (t) => {
    const f = real(t);
    const sel = f.select;
    f.select = (c) => { if (++n < 3) db.failRead = "throw"; else db.failRead = null; return sel(c); };
    return f;
  };
  assert.equal(await updateSession(db.client, seen(db), "me", "counter", counter, 0), "recovered");
  assert.equal(db.reads, 3);
});

test("a confirmed session can be cancelled, but never confirmed again or countered in place", async () => {
  const agreed = { ...base(), status: "confirmed" };
  let db = fakeDb([{ ...agreed }]);
  assert.equal(await updateSession(db.client, seen(db), "me", "cancel", { status: "cancelled" }), "ok");
  assert.equal(db.rows[0].status, "cancelled");
  db = fakeDb([{ ...agreed }]);
  assert.equal(await updateSession(db.client, seen(db), "me", "counter", counter), "stale");
  assert.deepEqual(db.rows[0], agreed);
});

test("withdrawing a proposal that was confirmed meanwhile does not cancel the agreed session", async () => {
  const db = fakeDb([{ ...base(), proposed_by: "me" }]);
  const shown = seen(db);
  Object.assign(db.rows[0], { status: "confirmed", updated_at: "2026-12-17T11:30:00.000Z" });
  assert.equal(await updateSession(db.client, shown, "me", "cancel", { status: "cancelled" }), "stale");
  assert.equal(db.rows[0].status, "confirmed");
});
