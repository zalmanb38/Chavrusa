// Unit tests for the pure helpers behind the Connect Request dialog.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function load(path, dependencies = {}) {
  const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, { exports, require: (name) => dependencies[name] });
  return exports;
}

// Arrays made inside the vm context are not reference-equal to ours.
const plain = (value) => JSON.parse(JSON.stringify(value));

const options = load("lib/profile-options.ts");
const lib = load("lib/connect-subjects.ts", { "@/lib/profile-options": options });

test("shared subjects come first, the rest follow, in the recipient's order", () => {
  const offered = lib.offeredSubjects(
    ["chumash", "gemara", "mishnah", "tanya"],
    ["tanya", "chumash", "halacha"],
  );
  assert.deepEqual(plain(offered.shared), ["chumash", "tanya"]);
  assert.deepEqual(plain(offered.others), ["gemara", "mishnah"]);
});

test("'other', unknown keys, duplicates and nulls are never offered", () => {
  const offered = lib.offeredSubjects(
    ["chumash", "other", "mussar", "chumash", null, "gemara"],
    ["other", "gemara"],
  );
  assert.deepEqual(plain(offered.shared), ["gemara"]);
  assert.deepEqual(plain(offered.others), ["chumash"]);
});

test("nothing to offer means a plain request", () => {
  assert.equal(lib.hasOfferedSubjects(lib.offeredSubjects([], ["chumash"])), false);
  assert.equal(lib.hasOfferedSubjects(lib.offeredSubjects(null, ["chumash"])), false);
  assert.equal(lib.hasOfferedSubjects(lib.offeredSubjects(["other"], [])), false);
  assert.equal(lib.hasOfferedSubjects(lib.offeredSubjects(["gemara"], [])), true);
});

test("a selection keeps only offered subjects, once each, in offered order", () => {
  const offered = lib.offeredSubjects(["chumash", "gemara", "mishnah"], ["gemara"]);
  assert.deepEqual(
    plain(lib.cleanSelection(["mishnah", "bogus", "gemara", "gemara", "other"], offered)),
    ["gemara", "mishnah"],
  );
  assert.deepEqual(plain(lib.cleanSelection([], offered)), []);
});

test("a selection is capped at the database limit", () => {
  const keys = options.TOPIC_KEYS.filter((k) => k !== "other");
  assert.ok(keys.length > lib.MAX_CONNECT_SUBJECTS);
  const offered = lib.offeredSubjects(keys, keys);
  assert.equal(lib.cleanSelection(keys, offered).length, lib.MAX_CONNECT_SUBJECTS);
  assert.equal(lib.MAX_CONNECT_SUBJECTS, 8);
});

test("the database's refusal is recognised, other errors are not", () => {
  assert.equal(lib.isInvalidSubjectsError({ message: "invalid_connect_subjects" }), true);
  assert.equal(lib.isInvalidSubjectsError({ message: "new row violates row-level security policy" }), false);
  assert.equal(lib.isInvalidSubjectsError(null), false);
});
