// Validator and privacy-shape tests for private learning compatibility (src/lib/compat).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function load(path, deps) {
  const src = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(src, { fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exports = {};
  runInNewContext(outputText, { exports, require: (n) => { assert.ok(Object.hasOwn(deps, n), n); return deps[n]; } });
  return exports;
}
const options = load("lib/compat/options.ts", {});
const { validateAnswers } = load("lib/compat/validate.ts", { "./options": options, "./model": {} });
const ok = (x) => validateAnswers(x).ok;

test("accepts a normal answer set and returns a clean copy", () => {
  const r = validateAnswers({ v: 1, general: { role: { own: ["read_aloud"], want: "complement", important: true }, pace: { own: ["slow"], want: "same" } },
    subjects: { gemara: { approach: ["iyun"], sources: ["rashi", "tosfos"], overrides: { depth: { own: ["iyun"], want: "same" } } } }, improve: ["iyun"], offer: ["language"] });
  assert.ok(r.ok);
  assert.deepEqual(JSON.parse(JSON.stringify(r.value.general.role)), { own: ["read_aloud"], want: "complement", important: true });
});
test("empty and skipped answers are valid", () => { assert.ok(ok({})); assert.ok(ok({ v: 1, general: {}, subjects: {} })); });
test("rejects anything outside the closed vocabulary (no free text anywhere)", () => {
  assert.ok(!ok({ general: { role: { own: ["<script>"] } } }));
  assert.ok(!ok({ general: { nonsense: { own: [] } } }));
  assert.ok(!ok({ general: { role: { own: ["listen"], want: "dominate" } } }));
  assert.ok(!ok({ subjects: { gemara: { sources: ["a made up name"] } } }));
  assert.ok(!ok({ subjects: { astrology: {} } }));
  assert.ok(!ok({ subjects: { gemara: { overrides: { experience: { want: "more" } } } } }));
  assert.ok(!ok({ improve: ["hacking"] }));
});
test("single-choice dimensions refuse several answers; arrays and oversize are refused", () => {
  assert.ok(!ok({ general: { pace: { own: ["slow", "fast"] } } }));
  assert.ok(!ok("string")); assert.ok(!ok([])); assert.ok(!ok(null));
  assert.ok(!ok({ general: { role: { own: Array(30).fill("listen") } } }));
});
test("importance without a stated want is dropped; 'any' is stored as no preference", () => {
  const r = validateAnswers({ general: { pace: { own: ["slow"], want: "any", important: true } } });
  assert.deepEqual(JSON.parse(JSON.stringify(r.value.general.pace)), { own: ["slow"] });
});
test("subject sections cover the requested subjects and every profile subject maps somewhere sane", () => {
  for (const s of ["gemara", "chumash", "mishnah", "chassidus", "rambam", "halacha"]) assert.ok(options.SECTIONS[s]);
  assert.equal(options.sectionOf("dafYomi"), "gemara");
  assert.equal(options.sectionOf("tanya"), "chassidus");
  assert.equal(options.sectionOf("tehillim"), "tehillim"); // no section: general answers only
});
test("inherited object keys are refused, never thrown on", () => {
  for (const bad of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
    assert.doesNotThrow(() => validateAnswers(JSON.parse(`{"general":{"${bad}":{"own":["x"]}}}`)));
    assert.ok(!ok(JSON.parse(`{"general":{"${bad}":{"own":["x"]}}}`)));
    assert.ok(!ok(JSON.parse(`{"subjects":{"${bad}":{}}}`)));
  }
});
