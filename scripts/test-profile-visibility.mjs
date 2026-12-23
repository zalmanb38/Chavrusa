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

const revoke = read("supabase/migrations/0072_revoke_raw_age_range.sql");

test("0071 is partial; 0072 completes it and keeps save_profile working", () => {
  assert.match(view, /PARTIAL implementation/);
  assert.match(revoke, /revoke select \(age_range\) on public\.profiles from authenticated/);
  // EXCLUDED.age_range would need SELECT on the revoked column.
  assert.doesNotMatch(revoke, /= excluded\.age_range/);
  assert.match(revoke, /age_range = coalesce\(p_profile->>'age_range', ''\)/);
});

test("the policy keeps the Blocked list readable and blocks win", () => {
  assert.match(policy, /private\.i_blocked\(id\)/);
  assert.match(policy, /not private\.has_blocked_me\(id\)/);
});

test("no app code selects or filters the raw age_range of another member", () => {
  const files = [
    "src/lib/browse-filters.ts",
    "src/app/[locale]/(member)/browse/page.tsx",
    "src/app/[locale]/(member)/requests/page.tsx",
    "src/app/[locale]/(member)/matches/[id]/page.tsx",
    "src/app/[locale]/(member)/profile/page.tsx",
  ];
  for (const f of files) {
    const src = read(f);
    assert.doesNotMatch(src, /\.in\("age_range"/, `${f} filters the raw column`);
    for (const m of src.matchAll(/select\(\s*"([^"]*)"/g)) {
      assert.doesNotMatch(m[1], /\bage_range\b/, `${f} selects the raw column: ${m[1].slice(0, 60)}`);
    }
  }
  const browse = read("src/lib/browse-filters.ts");
  assert.doesNotMatch(browse.slice(browse.indexOf("PROFILE_COLUMNS"), browse.indexOf("export function")), /age_range/);
});

test("probes cover blocking both ways, browse previews, admin functions and the revoke", () => {
  const probe = read("scripts/fixtures/profile-visibility-probe.sql");
  for (const needle of ["recipient blocked viewer", "viewer blocked recipient", "browse_preview_cards", "admin_list_users"]) {
    assert.ok(probe.includes(needle), needle);
  }
  assert.match(read("scripts/fixtures/age-range-revoke-probe.sql"), /age-range revoke probe passed/);
});
