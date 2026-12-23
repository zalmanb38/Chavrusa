-- 0086: privileges on public.profile_age_ranges are read-only for the API roles.
--
-- Housekeeping: the view is for reading. Remove every table and column privilege except SELECT for
-- authenticated. Idempotent; changes no data and no row rules; the view definition is untouched.
-- Number note: takes 0086; the AI spending-total migration that reserved it moves to 0088.

revoke all on public.profile_age_ranges from public, anon, authenticated, authenticator;
revoke all (id, age_range) on public.profile_age_ranges from public, anon, authenticated, authenticator;
grant select on public.profile_age_ranges to authenticated;
