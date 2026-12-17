-- Migration 0059, step 1 of 2 (release 2026-12-17).
-- Source: ACCOUNT-PRIVACY-01, finding P1 (profiles.phone readable by other members).
--
-- Additive and safe on its own: gives a member a way to read their OWN phone
-- number that will keep working after step 2 withdraws column-level SELECT on
-- profiles.phone from the API roles. Ship and deploy the app change that calls
-- it BEFORE step 2.
begin;

create or replace function public.my_phone()
returns table (phone text, phone_verified boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.phone, p.phone_verified
  from public.profiles p
  where p.id = (select auth.uid());
$$;

revoke all on function public.my_phone() from public, anon;
grant execute on function public.my_phone() to authenticated;

commit;
