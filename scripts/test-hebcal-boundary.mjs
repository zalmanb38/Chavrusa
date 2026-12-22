// Guards the licensing boundary for Today's Learning: Hebcal (@hebcal/core and @hebcal/hdate are GPL-2.0-or-later) is a
// development-time test oracle only. These tests fail if anything under src/ imports it, if it becomes a run-time
// dependency, or if the installed Hebcal packages change version or licence without the assessment being redone
// (docs/hebcal-licensing-assessment.md).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = new URL("..", import.meta.url).pathname;
const src = path.join(root, "src");

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(f)) out.push(p);
  }
  return out;
}
const files = walk(src);
const text = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));
const rel = (f) => path.relative(root, f);

function importsOf(code) {
  const out = [];
  const re = /(?:import|export)\s+(?!type\b)(?:[^'"]*?\sfrom\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
  for (const m of code.matchAll(re)) out.push(m[1] ?? m[2]);
  return out;
}
function resolve(from, spec) {
  let base;
  if (spec.startsWith("@/")) base = path.join(src, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

test("nothing under src/ imports @hebcal/*, and the own calendar code imports no package at all", () => {
  const offenders = files.filter((f) => importsOf(text.get(f)).some((s) => s.startsWith("@hebcal/")));
  assert.deepEqual(offenders.map(rel), []);
  const own = files.filter((f) => rel(f).startsWith("src/lib/today-learning/"));
  assert.ok(own.length >= 10, "found the Today's Learning files");
  for (const f of own) for (const spec of importsOf(text.get(f))) assert.ok(spec.startsWith(".") || spec.startsWith("@/"), `${rel(f)} imports ${spec}`);
});

test("Hebcal is a development dependency only (the test oracle), never a run-time dependency", () => {
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  for (const name of Object.keys(pkg.dependencies ?? {})) assert.ok(!name.startsWith("@hebcal/"), `${name} must be a devDependency`);
  assert.ok(pkg.devDependencies["@hebcal/core"] && pkg.devDependencies["@hebcal/learning"], "the oracle packages are installed for the tests");
  // The oracle lives under scripts/ and is never reachable from src/.
  for (const f of files) for (const spec of importsOf(text.get(f))) assert.ok(!/(^|\/)scripts\//.test(spec), `${rel(f)} imports ${spec}`);
});

test("no client component reaches Hebcal, however indirectly", () => {
  const clients = files.filter((f) => /^\s*["']use client["']/.test(text.get(f)));
  assert.ok(clients.length > 10, "found the client components");
  const bad = [];
  for (const entry of clients) {
    const seen = new Set();
    const stack = [[entry, [rel(entry)]]];
    while (stack.length) {
      const [f, chain] = stack.pop();
      if (seen.has(f)) continue;
      seen.add(f);
      for (const spec of importsOf(text.get(f) ?? "")) {
        if (spec.startsWith("@hebcal/")) bad.push([...chain, spec].join(" -> "));
        const r = resolve(f, spec);
        if (r && text.has(r)) stack.push([r, [...chain, rel(r)]]);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test("the Hebcal provider files stay out of client components and the browser build", () => {
  for (const f of files) {
    if (!/^\s*["']use client["']/.test(text.get(f))) continue;
    for (const spec of importsOf(text.get(f))) assert.ok(!/today-learning\/(schedule|hebcal-provider|provider)$/.test(spec), `${rel(f)} imports ${spec}`);
  }
});

test("the Hebcal test oracle is the version and licence the assessment was written for", () => {
  const expected = {
    "@hebcal/core": ["6.17.2", "GPL-2.0-or-later"],
    "@hebcal/hdate": ["0.23.3", "GPL-2.0-or-later"],
    "@hebcal/noaa": ["0.12.4", "LGPL-2.1"],
    "@hebcal/learning": ["6.13.2", "BSD-2-Clause"],
    "quick-lru": ["8.0.0", "MIT"],
    "temporal-polyfill": ["1.0.9", "MIT"],
    "temporal-spec": ["1.0.1", "Apache-2.0"],
  };
  for (const [name, [version, license]] of Object.entries(expected)) {
    const pkg = JSON.parse(readFileSync(path.join(root, "node_modules", name, "package.json"), "utf8"));
    assert.equal(pkg.version, version, `${name} version changed: redo docs/hebcal-licensing-assessment.md`);
    assert.equal(pkg.license, license, `${name} licence changed: redo docs/hebcal-licensing-assessment.md`);
  }
});

test("the interface exists and the default provider is the own one", () => {
  const p = readFileSync(path.join(src, "lib/today-learning/provider.ts"), "utf8");
  assert.match(p, /export interface CalendarProvider/);
  assert.match(p, /export const calendarProvider: CalendarProvider = \{\s*id: "own"/);
});
