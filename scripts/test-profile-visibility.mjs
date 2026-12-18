import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const policy = read("supabase/migrations/0070_profile_visibility_by_context.sql");
const view = read("supabase/migrations/0071_age_range_by_context.sql");

test("profile policy enforces is_looking for strangers, keeps self, admin, connections, blocks", () => {
  assert.match(policy, /id = \(select auth\.uid\(\)\)/);
  assert.match(policy, /public\.is_admin\(\)/);
  assert.match(policy, /not private\.has_blocked_me\(id\)/);
  assert.match(policy, /is_looking = true or private\.has_connection_with\(id\)/);
});

test("connection helper never counts declined requests and is not callable by anon", () => {
  assert.match(policy, /cr\.status in \('pending', 'accepted', 'admin_resolved'\)/);
  assert.doesNotMatch(policy, /'declined'\)/);
  assert.match(policy, /revoke all on function private\.has_connection_with\(uuid\) from public, anon/);
});

test("age range view masks hidden values for strangers and applies the same row rules", () => {
  assert.match(view, /'age_range' = any \(p\.hidden_fields\)/);
  assert.match(view, /private\.has_connection_with\(p\.id\)/);
  assert.match(view, /revoke all on public\.profile_age_ranges from public, anon/);
});

test("the real-Postgres probe ships with the migrations", () => {
  const probe = read("scripts/fixtures/profile-visibility-probe.sql");
  assert.match(probe, /visibility probe passed/);
});
