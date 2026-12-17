-- Migration 0062, step 2 of 2 (release 2026-12-17). Apply only AFTER 0059 and AFTER the #167 app change is deployed.
-- Source: ACCOUNT-PRIVACY-01, finding P1 (revised after Codex review of b15c333).
--
-- Problem (reproduced on a throwaway Postgres with synthetic members): the
-- "Profiles are viewable by authenticated users" policy exposes whole rows, so any
-- signed-in 18+ member can call the REST API for
--   select phone from profiles
-- and read every active member's phone number, although the Privacy Policy says
-- "Your phone number is not shown on your profile". The same column also let a
-- member probe numbers with  where phone = '+1...'  or order by phone.
--
-- Fix: replace the table-wide SELECT privilege with an EXPLICIT list of permitted
-- columns that omits phone. The list is written out below, not derived, so a
-- reviewer sees exactly what stays readable; a drift check refuses to run if the
-- table has a column that is in neither list (a new column must be classified on
-- purpose). Members read their own number through public.my_phone() (step 1); the
-- service role, and the definer functions admin_list_users and
-- record_phone_verification_attempt, are unaffected.
--
-- ORDER: apply only after (1) step 1 is applied and (2) the app change in commit
-- 06c2f1b (profile page via my_phone(), admin page via the service role) is
-- deployed. Nothing else may select profiles.phone, or use select("*") on profiles,
-- with a member or admin session.
--
-- ROLLBACK (also safe to run at any time):
--   grant select (phone) on public.profiles to authenticated;
-- (anon is deliberately left with no access to profiles at all; it never had a
--  policy that returns rows.)
--
-- Maintenance: a new profiles column is NOT readable by the API until it is added
-- to the list in the migration that creates it
--   grant select (new_col) on public.profiles to authenticated;
-- This is the intended safe default.
begin;
set local lock_timeout = '5s';

do $$
declare
  permitted constant text[] := array[
    'id','name','languages','topics','level','city','preference','availability',
    'phone_verified','is_active','created_at','updated_at','is_admin','suspended',
    'topic_other','country','region','neighborhood','meeting_spot','display_name_set',
    'age_range','hidden_fields','study_languages','frequency','time_of_day',
    'session_length','blurb','auth_link_notice_at','username','is_looking',
    'match_count','photo_public','topic_detail'
  ];
  withheld constant text[] := array['phone'];
  actual text[];
  unclassified text[];
  missing text[];
begin
  select array_agg(column_name::text order by column_name) into actual
  from information_schema.columns
  where table_schema = 'public' and table_name = 'profiles';

  select array_agg(c order by c) into unclassified
  from unnest(actual) c where c <> all (permitted || withheld);
  select array_agg(c order by c) into missing
  from unnest(permitted || withheld) c where c <> all (actual);

  if unclassified is not null then
    raise exception 'profiles has unclassified column(s) %; add to permitted or withheld', unclassified;
  end if;
  if missing is not null then
    raise exception 'listed column(s) % do not exist on profiles', missing;
  end if;

  revoke select on public.profiles from public, anon, authenticated;
  execute (
    select format('grant select (%s) on public.profiles to authenticated',
                  string_agg(quote_ident(c), ', '))
    from unnest(permitted) c
  );
end $$;

-- Post-conditions, evaluated against effective privileges (they include
-- anything inherited from PUBLIC):
do $$
declare c text;
begin
  if has_column_privilege('authenticated', 'public.profiles', 'phone', 'select')
     or has_column_privilege('anon', 'public.profiles', 'phone', 'select')
     or has_table_privilege('authenticated', 'public.profiles', 'select')
     or has_table_privilege('anon', 'public.profiles', 'select') then
    raise exception 'phone is still selectable, or a table-wide SELECT remains';
  end if;
  if not has_column_privilege('service_role', 'public.profiles', 'phone', 'select') then
    raise exception 'service_role lost phone';
  end if;
  for c in select unnest(array['id','name','phone_verified','is_active','suspended','is_looking','age_range','hidden_fields','photo_public']) loop
    if not has_column_privilege('authenticated', 'public.profiles', c, 'select') then
      raise exception 'authenticated lost %', c;
    end if;
  end loop;
end $$;

commit;
