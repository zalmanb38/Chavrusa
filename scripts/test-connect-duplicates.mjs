import assert from "node:assert/strict";
import { test } from "node:test";
import { isDuplicateRowError, liveStatusBeforeSend } from "../src/lib/connect.ts";

const NOW = Date.parse("2026-12-17T00:00:00Z");
const row = (requester_id, recipient_id, status, updated_at = "2026-12-16T00:00:00Z") =>
  ({ id: `${requester_id}-${recipient_id}-${status}`, requester_id, recipient_id, status, updated_at });

test("a stale page cannot send a request the other way while one is pending", () => {
  assert.equal(liveStatusBeforeSend([row("A", "B", "pending")], "B", "A", NOW), "pending_received");
  assert.equal(liveStatusBeforeSend([row("A", "B", "pending")], "A", "B", NOW), "pending_sent");
});

test("an existing match blocks a second request either way", () => {
  assert.equal(liveStatusBeforeSend([row("A", "B", "accepted")], "B", "A", NOW), "matched");
});

test("no rows, an old decline and a cooling-down decline leave the decision to the database", () => {
  assert.equal(liveStatusBeforeSend([], "A", "B", NOW), null);
  assert.equal(liveStatusBeforeSend([row("A", "B", "declined", "2026-11-01T00:00:00Z")], "A", "B", NOW), null);
  assert.equal(liveStatusBeforeSend([row("A", "B", "declined")], "A", "B", NOW), null);
});

test("a decline plus a newer pending request counts as pending", () => {
  const rows = [row("A", "B", "declined", "2026-11-01T00:00:00Z"), row("A", "B", "pending")];
  assert.equal(liveStatusBeforeSend(rows, "A", "B", NOW), "pending_sent");
});

test("only a unique violation counts as already sent or already blocked", () => {
  assert.equal(isDuplicateRowError({ code: "23505" }), true);
  assert.equal(isDuplicateRowError({ code: "42501" }), false);
  assert.equal(isDuplicateRowError(null), false);
});

