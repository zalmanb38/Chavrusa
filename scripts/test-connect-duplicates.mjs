import assert from "node:assert/strict";
import { test } from "node:test";
import { decideFromLookup, isDuplicateRowError, liveStatusBeforeSend } from "../src/lib/connect.ts";

const NOW = Date.parse("2026-12-17T00:00:00Z");
const row = (requester_id, recipient_id, status, updated_at = "2026-12-16T00:00:00Z") =>
  ({ id: `${requester_id}-${recipient_id}-${status}`, requester_id, recipient_id, status, updated_at });
const live = (rows, me, other) => liveStatusBeforeSend(rows, me, other, NOW);

test("a stale page cannot send a request the other way while one is pending", () => {
  assert.equal(live([row("A", "B", "pending")], "B", "A").status, "pending_received");
  assert.equal(live([row("A", "B", "pending")], "A", "B").status, "pending_sent");
});

test("the request direction and id reported are the real ones", () => {
  const found = live([row("A", "B", "pending")], "B", "A");
  assert.deepEqual(found, { status: "pending_received", requestId: "A-B-pending" });
});

test("an existing match is a match, with its own id, whichever way it was asked", () => {
  assert.deepEqual(live([row("A", "B", "accepted")], "B", "A"), { status: "matched", requestId: "A-B-accepted" });
  assert.deepEqual(live([row("A", "B", "accepted")], "A", "B"), { status: "matched", requestId: "A-B-accepted" });
});

test("an accepted match wins over a leftover pending row", () => {
  const rows = [row("A", "B", "pending"), row("B", "A", "accepted")];
  assert.equal(live(rows, "A", "B").status, "matched");
});

test("declines, old or cooling down, and admin-resolved rows are not live", () => {
  assert.equal(live([], "A", "B"), null);
  assert.equal(live([row("A", "B", "declined", "2026-11-01T00:00:00Z")], "A", "B"), null);
  assert.equal(live([row("A", "B", "declined")], "A", "B"), null);
  assert.equal(live([row("A", "B", "admin_resolved")], "A", "B"), null);
  assert.equal(live([row("B", "A", "admin_resolved")], "A", "B"), null);
});

test("a decline plus a newer pending request counts as pending", () => {
  const rows = [row("A", "B", "declined", "2026-11-01T00:00:00Z"), row("A", "B", "pending")];
  assert.equal(live(rows, "A", "B").status, "pending_sent");
});

test("a failed lookup is a failure, never an empty result", () => {
  const failed = decideFromLookup({ data: null, error: { message: "network down" } }, "A", "B", NOW);
  assert.deepEqual(failed, { kind: "failed", message: "network down" });
  // Even when stale data came back alongside the error.
  assert.equal(decideFromLookup({ data: [], error: { message: "x" } }, "A", "B", NOW).kind, "failed");
  assert.equal(decideFromLookup({ data: [], error: null }, "A", "B", NOW).kind, "clear");
  assert.equal(decideFromLookup({ data: null, error: null }, "A", "B", NOW).kind, "clear");
  assert.equal(decideFromLookup({ data: [row("B", "A", "pending")], error: null }, "A", "B", NOW).kind, "live");
});

test("only a unique violation counts as already sent or already blocked", () => {
  assert.equal(isDuplicateRowError({ code: "23505" }), true);
  assert.equal(isDuplicateRowError({ code: "42501" }), false);
  assert.equal(isDuplicateRowError(null), false);
});
