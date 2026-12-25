// Loads the import-free modules in src/lib/learning-center for node tests, the
// same way scripts/library-ts.mjs loads the Library ones. "./x" resolves inside
// learning-center and "../library/x" through the Library loader.
import { readFileSync } from "node:fs";
import ts from "typescript";
import { loadLib } from "./library-ts.mjs";

const cache = new Map();

const calendar = new Map();

// The self-contained Hebrew calendar (no third-party library), used by the planner to skip Shabbos and Yom Tov.
function loadOwnCalendar(name) {
  if (calendar.has(name)) return calendar.get(name);
  const source = readFileSync(new URL(`../src/lib/today-learning/own/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  new Function("module", "exports", "require", outputText)(mod, mod.exports, (id) => loadOwnCalendar(id.slice(2)));
  calendar.set(name, mod.exports);
  return mod.exports;
}

export function loadLearning(name) {
  if (cache.has(name)) return cache.get(name);
  const source = readFileSync(new URL(`../src/lib/learning-center/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  cache.set(name, mod.exports);
  const req = (id) => {
    if (id.startsWith("../today-learning/own/")) return loadOwnCalendar(id.slice("../today-learning/own/".length));
    if (id.startsWith("../library/")) return loadLib(id.slice("../library/".length));
    if (id.startsWith("./")) return loadLearning(id.slice(2));
    throw new Error(`learning-center module ${name} may not import ${id}`);
  };
  new Function("module", "exports", "require", outputText)(mod, mod.exports, req);
  cache.set(name, mod.exports);
  return mod.exports;
}
