// The Library and Today's Learning each format Hebrew numerals; a member must never see the two disagree.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function load(path) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  new Function("module", "exports", "require", outputText)(mod, mod.exports, () => ({}));
  return mod.exports;
}

test("Library and Today's Learning number 1 to 999 identically", () => {
  const { toHebrewNumeral } = load("../src/lib/library/reference.ts");
  const { hebrewNumeral } = load("../src/lib/today-learning/own/numerals.ts");
  for (let n = 1; n <= 999; n++) assert.equal(toHebrewNumeral(n), hebrewNumeral(n), `n=${n}`);
});
