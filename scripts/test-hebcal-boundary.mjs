// Guards the licensing boundary for Today's Learning: Hebcal (@hebcal/core and @hebcal/hdate are GPL-2.0-or-later) is a
// no longer a dependency of any kind (its results are frozen as hashes in scripts/fixtures/). These tests fail if anything
// under src/ imports it, if it returns to package.json or the lockfile, or if client code reaches the calendar files.
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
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
const rel = (f) => path.relative(root, f).split(path.sep).join("/");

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

test("Hebcal is not a dependency at all, not even for development or tests", () => {
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  for (const group of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    for (const name of Object.keys(pkg[group] ?? {})) assert.ok(!name.startsWith("@hebcal/"), `${name} must not be in ${group}`);
  }
  const lock = readFileSync(path.join(root, "package-lock.json"), "utf8");
  assert.ok(!/@hebcal\//.test(lock), "package-lock.json must not mention @hebcal");
  assert.ok(!existsSync(path.join(root, "scripts", "oracle")), "the Hebcal oracle is gone; its results are frozen as hashes");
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

test("the interface exists and the default provider is the own one", () => {
  const p = readFileSync(path.join(src, "lib/today-learning/provider.ts"), "utf8");
  assert.match(p, /export interface CalendarProvider/);
  assert.match(p, /export const calendarProvider: CalendarProvider = \{\s*id: "own"/);
});

test("the BSD-2 notice for the vendored study-cycle data ships with the source and in THIRD_PARTY_NOTICES.md", () => {
  const notice = readFileSync(path.join(root, "THIRD_PARTY_NOTICES.md"), "utf8");
  const data = readFileSync(path.join(root, "src", "lib", "today-learning", "own", "learning-data.ts"), "utf8");
  for (const text of [notice, data]) {
    assert.match(text, /BSD 2-Clause License/);
    assert.match(text, /Copyright \(c\) 2026, hebcal/);
    assert.match(text, /Redistributions of source code must retain the above copyright notice/);
    assert.match(text, /Redistributions in binary form must reproduce the above copyright notice/);
    assert.match(text, /EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE/);
  }
});

test("the BSD-2 notice is complete: the full original @hebcal/learning 6.13.2 licence text appears in every file that carries it", () => {
  const norm = (t) => t.replace(/(^|\n)\s*\/\/ ?/g, " ").replace(/\s+/g, " ").trim();
  const original = norm(readFileSync(path.join(root, "scripts", "fixtures", "hebcal-learning-6.13.2-LICENSE.txt"), "utf8"));
  assert.match(original, /SUCH DAMAGE\.$/);
  for (const f of ["THIRD_PARTY_NOTICES.md", "src/lib/today-learning/own/learning-data.ts", "src/lib/today-learning/own/more-data.ts"]) {
    assert.ok(norm(readFileSync(path.join(root, f), "utf8")).includes(original), `${f} carries the complete, unaltered licence text`);
  }
});
