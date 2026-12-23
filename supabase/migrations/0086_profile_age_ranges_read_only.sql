<<<<<<< HEAD
-- 0086: make public.profile_age_ranges read-only for the API roles.
--
-- 0071 created this owner-rights view (security_invoker = false) and granted SELECT to authenticated,
-- but Supabase's default privileges also give authenticated INSERT/UPDATE/DELETE/TRUNCATE on every new
-- object in public, and a single-table view is auto-updatable. A DELETE through the view therefore ran
-- as the view owner against public.profiles, skipping RLS (independent review U1, 23 Dec 2026).
--
-- Smallest fix: take every table and column privilege away from the API roles and PUBLIC, then grant SELECT back.
--
-- NUMBER NOTE: 0086 had been reserved by Local's unpublished AI Chavrusa work (anonymous AI spending total).
-- Zalman, 23 Dec 2026: this security correction takes 0086; the AI migration is renumbered later (next free
-- number after this one, 0087 or later, recheck main; 0087 is also used by the proposed suspended age-range view).
-- Idempotent. Changes no data and no row rules. The view's definition is untouched (the suspended /
-- unconfirmed viewer rule is a separate change, proposed as 0087).
--
-- Rollback: nothing needs rolling back for safety. To restore the old (unsafe) state, which is NOT
-- recommended: grant insert, update, delete, truncate on public.profile_age_ranges to authenticated;
--
-- Verify (read-only): supabase/tests/0086_profile_age_ranges_read_only.sql.

-- Table-level privileges (REVOKE ALL on a relation does not remove column-level grants, so those follow).
revoke all on public.profile_age_ranges from public, anon, authenticated, authenticator;
revoke all (id, age_range) on public.profile_age_ranges from public, anon, authenticated, authenticator;
grant select on public.profile_age_ranges to authenticated;
-- Roles that merely inherit from another role are covered by the effective-privilege checks in the test
-- and in verify-readonly.sql; if any non-owner role other than service_role still shows write access
-- there, revoke from that role by name.
=======
-- 0086: privileges on public.profile_age_ranges are read-only for the API roles.
--
-- Housekeeping: the view is for reading. Remove every table and column privilege except SELECT for
-- authenticated. Idempotent; changes no data and no row rules; the view definition is untouched.
-- Number note: takes 0086; the AI spending-total migration that reserved it moves to 0088.

revoke all on public.profile_age_ranges from public, anon, authenticated, authenticator;
revoke all (id, age_range) on public.profile_age_ranges from public, anon, authenticated, authenticator;
grant select on public.profile_age_ranges to authenticated;
>>>>>>> 0ae9d25
