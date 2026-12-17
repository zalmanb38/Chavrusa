import assert from "node:assert/strict";
import { test } from "node:test";
import { findDeliveredSend } from "../src/lib/messages.ts";

const msg = (id, sender_id, body) => ({ id, connect_request_id: "m", sender_id, body, created_at: "2026-12-17T00:00:00Z", read_at: null });

test("a send whose reply was lost is recognised once the thread reloads", () => {
  const known = new Set(["old"]);
  const before = [msg("old", "me", "shalom")];
  assert.equal(findDeliveredSend(before, "me", "shalom", known), null);
  const after = [...before, msg("new", "me", "shalom")];
  assert.equal(findDeliveredSend(after, "me", " shalom ", known)?.id, "new");
});

test("the other person's identical words do not count as delivery", () => {
  assert.equal(findDeliveredSend([msg("x", "them", "shalom")], "me", "shalom", new Set()), null);
});

