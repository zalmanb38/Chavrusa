// The database refuses a request subject that is not in request_subject_keys
// (migration 0047). This fails when TOPIC_KEYS gains a subject that no
// migration has added to that list, so a new subject cannot ship with
// requests for it silently rejected.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/profile-options.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const exports = {};
runInNewContext(outputText, { exports });
const topicKeys = JSON.parse(JSON.stringify(exports.TOPIC_KEYS)).filter((k) => k !== "other");

const dir = new URL("../supabase/migrations/", import.meta.url);
const seeded = new Set();
for (const file of readdirSync(dir)) {
  if (!file.endsWith(".sql")) continue;
  const sql = readFileSync(new URL(file, dir), "utf8");
  for (const block of sql.matchAll(/insert into public\.request_subject_keys\s*\(key\)\s*values([\s\S]*?)(?:on conflict|;)/gi)) {
    for (const key of block[1].matchAll(/\('([A-Za-z]+)'\)/g)) seeded.add(key[1]);
  }
}

test("every offered subject is on the database's request subject list", () => {
  const missing = topicKeys.filter((key) => !seeded.has(key));
  assert.deepEqual(missing, [], `add to request_subject_keys in a migration: ${missing.join(", ")}`);
});
