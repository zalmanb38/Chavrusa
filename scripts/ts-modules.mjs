// Loads TypeScript modules that import each other with extension-less relative paths (src/lib/today-learning/**) for
// node tests: transpile with typescript, run as CommonJS, resolve "./x" to "./x.ts". Third-party imports are refused.
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const cache = new Map();

export function loadTs(file) {
  const abs = path.resolve(file);
  if (cache.has(abs)) return cache.get(abs);
  const { outputText } = ts.transpileModule(readFileSync(abs, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  cache.set(abs, mod.exports);
  const req = (id) => {
    if (!id.startsWith(".")) throw new Error(`${abs} may not import ${id}`);
    return loadTs(path.resolve(path.dirname(abs), `${id}.ts`));
  };
  new Function("module", "exports", "require", outputText)(mod, mod.exports, req);
  cache.set(abs, mod.exports);
  return mod.exports;
}
