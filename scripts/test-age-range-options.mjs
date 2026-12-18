import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("every age range the site offers is allowed by the database constraint", () => {
  const options = read("src/lib/profile-options.ts");
  const start = options.indexOf("export const AGE_RANGES");
  const list = options.slice(start, options.indexOf("] as const", start));
  const offered = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(offered.includes("beis_medrash") && offered.includes("kollel") && offered.includes("18-20"));
  const sql = read("supabase/migrations/0074_age_range_options_match_the_site.sql").replace(/--.*$/gm, "");
  const allowed = new Set([...sql.slice(sql.indexOf("check (")).matchAll(/'([^']*)'/g)].map((m) => m[1]));
  for (const v of offered) assert.ok(allowed.has(v), `${v} is offered but not allowed`);
  // Nothing previously storable becomes invalid.
  for (const v of ["", "18-22", "23-25", "26-30", "31-35", "81+"]) assert.ok(allowed.has(v), `${v} would be rejected`);
});

test("the migration changes only the constraint", () => {
  const sql = read("supabase/migrations/0074_age_range_options_match_the_site.sql").replace(/--.*$/gm, "");
  assert.doesNotMatch(sql, /\b(grant|revoke|policy|create view|create or replace function|update|delete)\b/i);
});
