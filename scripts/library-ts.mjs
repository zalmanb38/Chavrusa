// Loads the import-free library modules in src/lib/library for node scripts
// and tests, the same way the other test files load src/lib/*.ts: transpile
// with typescript, run in a fresh context. Relative requires are resolved
// inside src/lib/library.
import { readFileSync } from "node:fs";
import ts from "typescript";

const cache = new Map();

export function loadLib(name) {
  if (cache.has(name)) return cache.get(name);
  const source = readFileSync(new URL(`../src/lib/library/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  cache.set(name, mod.exports);
  const req = (id) => {
    if (id.startsWith("./")) return loadLib(id.slice(2));
    throw new Error(`library module ${name} may not import ${id}`);
  };
  new Function("module", "exports", "require", outputText)(mod, mod.exports, req);
  cache.set(name, mod.exports);
  return mod.exports;
}
