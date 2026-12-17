import assert from "node:assert/strict";
import { test } from "node:test";
import { draftIdentity, findDeliveredSend, isMessageId } from "../src/lib/messages.ts";

const msg = (id, sender_id, body) => ({ id, connect_request_id: "m", sender_id, body, created_at: "2026-12-17T00:00:00Z", read_at: null });
let n = 0;
const mint = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

test("a retry of the same text keeps its identity; new text gets a new one", () => {
  const first = draftIdentity(null, " shalom ", mint);
  const retry = draftIdentity(first, "shalom", mint);
  assert.equal(retry.id, first.id);
  assert.notEqual(draftIdentity(first, "shalom aleichem", mint).id, first.id);
});

test("two tabs sending identical words have different identities", () => {
  const tabA = draftIdentity(null, "same words", mint);
  const tabB = draftIdentity(null, "same words", mint);
  assert.notEqual(tabA.id, tabB.id);
});

test("delivery is recognised by logical id, not by matching text", () => {
  const mine = draftIdentity(null, "same words", mint);
  const otherTab = draftIdentity(null, "same words", mint);
  // The other tab's identical message arrived; ours did not.
  const thread = [msg(otherTab.id, "me", "same words")];
  assert.equal(findDeliveredSend(thread, "me", mine.id), null);
  assert.equal(findDeliveredSend(thread, "me", otherTab.id)?.id, otherTab.id);
  // Once ours lands too, it is found and the other is left alone.
  assert.equal(findDeliveredSend([...thread, msg(mine.id, "me", "same words")], "me", mine.id)?.id, mine.id);
});

test("someone else's message with that id is not our delivery", () => {
  assert.equal(findDeliveredSend([msg("x", "them", "hi")], "me", "x"), null);
});

test("only UUIDs are accepted as a client message id", () => {
  assert.equal(isMessageId(mint()), true);
  for (const bad of ["", "abc", 5, null, undefined, "00000000-0000-4000-8000-00000000000z"]) {
    assert.equal(isMessageId(bad), false);
  }
});

test("only the exact logical id acknowledged by the server counts as stored", async () => {
  const { acknowledgedSend } = await import("../src/lib/messages.ts");
  const id = mint();
  assert.deepEqual(acknowledgedSend({ ok: true, id, created_at: "2026-12-17T00:00:00Z" }, id), { id, created_at: "2026-12-17T00:00:00Z" });
  assert.deepEqual(acknowledgedSend({ ok: true, id }, id), { id, created_at: null });
  // A 2xx that proves nothing: keep the draft and its identity.
  for (const bad of [null, undefined, "", "ok", [], {}, { ok: true }, { ok: true, id: null }, { ok: true, id: mint() }, { ok: false, id }, { id }]) {
    assert.equal(acknowledgedSend(bad, id), null);
  }
});
