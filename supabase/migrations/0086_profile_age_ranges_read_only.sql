-- 0086: make public.profile_age_ranges read-only for the API roles.
--
-- 0071 created this owner-rights view (security_invoker = false) and granted SELECT to authenticated,
-- but Supabase's default privileges also give authenticated INSERT/UPDATE/DELETE/TRUNCATE on every new
-- object in public, and a single-table view is auto-updatable. A DELETE through the view therefore ran
-- as the view owner against public.profiles, skipping RLS (independent review U1, 23 Dec 2026).
--
-- Smallest fix: take every privilege away from the API roles and PUBLIC, then grant SELECT back.
-- Idempotent. Changes no data and no row rules. The view's definition is untouched (the suspended /
-- unconfirmed viewer rule is a separate change, proposed as 0087).
--
-- Rollback: nothing needs rolling back for safety. To restore the old (unsafe) state, which is NOT
-- recommended: grant insert, update, delete, truncate on public.profile_age_ranges to authenticated;
--
-- Verify (read-only): supabase/tests/0086_profile_age_ranges_read_only.sql.

revoke all on public.profile_age_ranges from public, anon, authenticated;
grant select on public.profile_age_ranges to authenticated;
