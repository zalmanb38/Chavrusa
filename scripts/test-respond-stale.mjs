import assert from "node:assert/strict";
import { test } from "node:test";
import { answerApplied } from "../src/lib/connect.ts";

test("an answer that changed no row is not treated as applied", () => {
  assert.equal(answerApplied([]), false);
  assert.equal(answerApplied(null), false);
  assert.equal(answerApplied([{ id: "r" }]), true);
});
