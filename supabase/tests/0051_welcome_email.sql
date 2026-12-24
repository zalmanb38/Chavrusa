-- Behaviour test for 0051 on a THROWAWAY Postgres only. Minimal shim of the
-- tables the claim function reads; synthetic users only. Prints PASS/FAIL and
-- raises at the end if anything failed.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text, email_confirmed_at timestamptz,
  created_at timestamptz default now(), deleted_at timestamptz, banned_until timestamptz,
  raw_user_meta_data jsonb default '{}');
-- (public.profiles, notification_preferences and age_confirmations come from the full migration chain)
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

-- legacy member, created BEFORE the migration
insert into auth.users (id,email,email_confirmed_at,created_at) values
 ('00000000-0000-0000-0000-0000000000a1','legacy@x.test',now(),now()-interval '30 days'),
 ('00000000-0000-0000-0000-0000000000a2','legacyfresh@x.test',now(),now()-interval '1 minute');
insert into public.profiles (id) values ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000a2') on conflict (id) do nothing;
insert into public.age_confirmations (user_id) values ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000a2') on conflict do nothing;

\i supabase/migrations/0051_welcome_email.sql
\i supabase/migrations/0051_welcome_email.sql

-- before activation nothing is claimable, even a perfect new account
insert into auth.users (id,email,email_confirmed_at,created_at) values ('00000000-0000-0000-0000-0000000000b1','pre@x.test',now(),now());
insert into public.profiles (id) values ('00000000-0000-0000-0000-0000000000b1') on conflict (id) do nothing;
insert into public.age_confirmations (user_id) values ('00000000-0000-0000-0000-0000000000b1') on conflict do nothing;
select 'unarmed claim count: ' || count(*) from public.claim_welcome_email('00000000-0000-0000-0000-0000000000b1');
select pg_sleep(0.1);
select 'armed at ' || public.arm_welcome_email();
select 'arm is once: ' || (public.arm_welcome_email() = (select eligible_after from public.welcome_email_settings));

create temp table results (label text, ok boolean);
create function pg_temp.chk(label text, ok boolean) returns void language sql as
$$ insert into results values (label, coalesce(ok,false)); select null::void $$;
create function pg_temp.mk(n int, confirmed boolean default true, age boolean default true,
  susp boolean default false, pref boolean default true, meta jsonb default '{"locale":"he"}') returns uuid
language plpgsql as $$
declare u uuid := ('00000000-0000-0000-0000-0000000001' || lpad(n::text,2,'0'))::uuid;
begin
  insert into auth.users (id,email,email_confirmed_at,created_at,raw_user_meta_data)
   values (u,'u'||n||'@x.test', case when confirmed then now() end, now() + interval '1 second', meta);
  insert into public.profiles (id, suspended) values (u, susp) on conflict (id) do update set suspended = excluded.suspended;
  if age then insert into public.age_confirmations (user_id) values (u) on conflict do nothing; end if;
  if not pref then insert into public.notification_preferences (id, new_member_emails) values (u,false) on conflict (id) do update set new_member_emails = false; end if;
  return u;
end $$;
create function pg_temp.claims(u uuid) returns int language sql as
$$ select count(*)::int from public.claim_welcome_email(u) $$;

select pg_temp.chk('signed up before activation (even after deploy) never claimable', pg_temp.claims('00000000-0000-0000-0000-0000000000b1')=0);
select pg_temp.chk('legacy member (old) never claimable', pg_temp.claims('00000000-0000-0000-0000-0000000000a1')=0);
select pg_temp.chk('account created before migration never claimable', pg_temp.claims('00000000-0000-0000-0000-0000000000a2')=0);
select pg_temp.chk('eligible new member claims once', pg_temp.claims(pg_temp.mk(1))=1);
select pg_temp.chk('second claim refused (exactly once)', pg_temp.claims('00000000-0000-0000-0000-000000000101')=0);
select pg_temp.chk('claim returns email and registration locale', (
  select c.email='u10@x.test' and c.locale='he' from public.claim_welcome_email(pg_temp.mk(10)) c));
select pg_temp.chk('unconfirmed email refused', pg_temp.claims(pg_temp.mk(2,confirmed=>false))=0);
select pg_temp.chk('no 18+ confirmation refused', pg_temp.claims(pg_temp.mk(3,age=>false))=0);
select pg_temp.chk('suspended refused', pg_temp.claims(pg_temp.mk(4,susp=>true))=0);
select pg_temp.chk('community email off refused', pg_temp.claims(pg_temp.mk(5,pref=>false))=0);
create function pg_temp.scenario(kind text) returns boolean language plpgsql as $$
declare u uuid;
begin
  if kind = 'noprofile' then
    u := '00000000-0000-0000-0000-000000000106';
    insert into auth.users (id,email,email_confirmed_at,created_at) values (u,'n@x.test',now(),now()+interval '1 second');
    return pg_temp.claims(u)=0;
  elsif kind = 'banned' then
    u := pg_temp.mk(7); update auth.users set banned_until = now()+interval '1 day' where id=u;
    return pg_temp.claims(u)=0;
  elsif kind = 'old' then
    u := pg_temp.mk(8); update auth.users set created_at = now()-interval '8 days' where id=u;
    return pg_temp.claims(u)=0;
  elsif kind = 'release' then
    u := '00000000-0000-0000-0000-000000000101';
    delete from public.welcome_emails where user_id=u;
    return pg_temp.claims(u)=1;
  elsif kind = 'unknown' then
    u := pg_temp.mk(9);
    if pg_temp.claims(u)<>1 then return false; end if;
    update public.welcome_emails set status='unknown' where user_id=u;
    return pg_temp.claims(u)=0;
  end if;
end $$;
select pg_temp.chk('missing profile refused (fail closed)', pg_temp.scenario('noprofile'));
select pg_temp.chk('banned refused', pg_temp.scenario('banned'));
select pg_temp.chk('unknown user refused', pg_temp.claims(gen_random_uuid())=0);
select pg_temp.chk('older than 7 days refused', pg_temp.scenario('old'));
select pg_temp.chk('settings row is single', (select count(*)=1 from public.welcome_email_settings));
select pg_temp.chk('anon/authenticated cannot read claims table',
  not has_table_privilege('authenticated','public.welcome_emails','select') and not has_table_privilege('anon','public.welcome_emails','select'));
select pg_temp.chk('only service_role can execute claim',
  has_function_privilege('service_role','public.claim_welcome_email(uuid)','execute')
  and not has_function_privilege('authenticated','public.claim_welcome_email(uuid)','execute'));
select pg_temp.chk('released claim can be re-claimed', pg_temp.scenario('release'));
select pg_temp.chk('sent/unknown status rows block reclaim', pg_temp.scenario('unknown'));

select label || ': ' || case when ok then 'PASS' else 'FAIL' end from results;
do $$ begin if exists (select 1 from pg_temp.results where not ok) then raise exception 'FAILURES'; end if; end $$;
