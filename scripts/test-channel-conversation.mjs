// Run with node --test scripts/test-channel-conversation.mjs. Pure logic, no network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const src = readFileSync(new URL("../src/lib/channels/conversation.ts", import.meta.url), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { step, parseSmsCommand } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

test("STOP works from every state and opts out", () => {
  for (const s of [{ name: "idle" }, { name: "browsing", candidateIds: ["a"] }, { name: "confirm_request", candidateId: "a" }]) {
    const r = step(s, { kind: "stop" });
    assert.equal(r.state.name, "stopped");
    assert.deepEqual(r.effects, [{ type: "opt_out_channel" }]);
  }
});
test("stopped ignores everything except START", () => {
  const r = step({ name: "stopped" }, { kind: "find" });
  assert.equal(r.reply, "send_start_to_resume");
  assert.deepEqual(r.effects, []);
  assert.equal(step({ name: "stopped" }, { kind: "start" }).state.name, "idle");
});
test("find, choose, confirm sends one request", () => {
  let r = step({ name: "idle" }, { kind: "find" }, { candidateIds: ["p1", "p2"] });
  assert.equal(r.effects[0].type, "load_suggestions");
  r = step(r.state, { kind: "choose", index: 2 });
  assert.deepEqual(r.state, { name: "confirm_request", candidateId: "p2" });
  r = step(r.state, { kind: "yes" });
  assert.deepEqual(r.effects, [{ type: "send_connect_request", candidateId: "p2" }]);
});
test("out-of-range choice is not understood and sends nothing", () => {
  const r = step({ name: "browsing", candidateIds: ["p1"] }, { kind: "choose", index: 3 });
  assert.equal(r.reply, "not_understood");
  assert.deepEqual(r.effects, []);
});
test("decline is silent", () => {
  assert.equal(step({ name: "idle" }, { kind: "decline" }).effects[0].type, "decline_request_silently");
});
test("SMS parser", () => {
  assert.deepEqual(parseSmsCommand(" yes 2 "), { kind: "choose", index: 2 });
  assert.deepEqual(parseSmsCommand("Stop"), { kind: "stop" });
  assert.deepEqual(parseSmsCommand("הפסק"), { kind: "stop" });
  assert.deepEqual(parseSmsCommand("time 1"), { kind: "pick_slot", index: 1 });
  assert.deepEqual(parseSmsCommand("blah"), { kind: "unknown" });
});
