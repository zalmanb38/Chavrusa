import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeThreadMessages, unreadCount } from "../src/lib/messages.ts";

const row = (id, created_at, sender_id = "viewer") => ({
  id, connect_request_id: "match", sender_id, body: id, created_at, read_at: null,
});

test("overlapping snapshots keep acknowledged sends once, in database time order", () => {
  const early = row("z", "2026-01-01T00:00:00.123001+00:00", "partner");
  const sent = row("b", "2026-01-01T00:00:00.123002+00:00");
  const tie = { ...sent, id: "a" };
  const canonical = { ...sent, read_at: sent.created_at };
  for (const snapshot of [[tie, early], [canonical, tie, early], [early, tie]]) {
    const messages = mergeThreadMessages(snapshot, [sent]);
    assert.deepEqual(messages.map(m => m.id), ["z", "a", "b"]);
    assert.equal(messages[2], snapshot.includes(canonical) ? canonical : sent);
    assert.equal(unreadCount(messages, "viewer"), 1);
  }
});
