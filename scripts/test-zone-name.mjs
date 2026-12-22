import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { loadTs } from "./ts-modules.mjs";

const { friendlyTimeZone } = loadTs(fileURLToPath(new URL("../src/lib/learning-center/zone-name.ts", import.meta.url)));

test("time zones read as place names, not region paths", () => {
  assert.equal(friendlyTimeZone("America/New_York"), "New York");
  assert.equal(friendlyTimeZone("Asia/Jerusalem"), "Jerusalem");
  assert.equal(friendlyTimeZone("America/Argentina/Buenos_Aires"), "Buenos Aires");
  assert.equal(friendlyTimeZone("America/Indiana/Indianapolis"), "Indianapolis");
  assert.equal(friendlyTimeZone("UTC"), "UTC");
});

test("no two zones the browser offers share a friendly name (the list stays unambiguous)", () => {
  const zones = Intl.supportedValuesOf("timeZone");
  const seen = new Map();
  for (const z of zones) {
    const f = friendlyTimeZone(z);
    assert.ok(!seen.has(f), `${z} and ${seen.get(f)} are both "${f}"`);
    seen.set(f, z);
  }
});
