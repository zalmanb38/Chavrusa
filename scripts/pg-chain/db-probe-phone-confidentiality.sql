-- Effective-permission probe for the phone fix (throwaway Postgres only).
-- Run AFTER the repo migrations and BOTH 0054b files. Every denial is exercised as the
-- real role (set role), not inferred from catalogue views. Rolled back at the end.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values
  ('00000000-0000-0000-0000-0000000000c1','probe-c@example.test'),
  ('00000000-0000-0000-0000-0000000000d1','probe-d@example.test');
insert into age_confirmations(user_id) values ('00000000-0000-0000-0000-0000000000c1'),('00000000-0000-0000-0000-0000000000d1');
update profiles set name='C', phone='+15550000003', is_looking=true where id='00000000-0000-0000-0000-0000000000c1';
update profiles set name='D', phone='+15550000004', is_looking=true where id='00000000-0000-0000-0000-0000000000d1';

create temp table probe_result(step text, outcome text);
grant all on probe_result to public;

-- helper: run a statement as a role, record whether it was denied
create or replace function pg_temp.attempt(role_name text, jwt_sub text, stmt text, step text) returns void
language plpgsql as $$
declare outcome text;
begin
  execute format('set local role %I', role_name);
  perform set_config('request.jwt.claim.sub', coalesce(jwt_sub,''), true);
  perform set_config('request.jwt.claim.role', role_name, true);
  begin
    execute stmt;
    outcome := 'allowed';
  exception when insufficient_privilege then outcome := 'denied';
  end;
  reset role;
  insert into probe_result values (step, outcome);
end $$;

select pg_temp.attempt('authenticated','00000000-0000-0000-0000-0000000000c1','select phone from public.profiles where id=''00000000-0000-0000-0000-0000000000d1''','member reads another phone');
select pg_temp.attempt('authenticated','00000000-0000-0000-0000-0000000000c1','select phone from public.profiles where id=''00000000-0000-0000-0000-0000000000c1''','member reads OWN phone column directly');
select pg_temp.attempt('authenticated','00000000-0000-0000-0000-0000000000c1','select * from public.profiles','select * on profiles');
select pg_temp.attempt('authenticated','00000000-0000-0000-0000-0000000000c1','select id from public.profiles where phone=''+15550000004''','filter by phone (enumeration)');
select pg_temp.attempt('authenticated','00000000-0000-0000-0000-0000000000c1','select id from public.profiles order by phone','order by phone');
select pg_temp.attempt('authenticated','00000000-0000-0000-0000-0000000000c1','update public.profiles set blurb=blurb where id=''00000000-0000-0000-0000-0000000000c1'' returning phone','returning phone');
select pg_temp.attempt('authenticated','00000000-0000-0000-0000-0000000000c1','select count(*) from public.profiles where phone is not null','aggregate on phone');
select pg_temp.attempt('authenticated','00000000-0000-0000-0000-0000000000c1','select name, phone_verified, is_looking, hidden_fields, photo_public from public.profiles','permitted columns');
select pg_temp.attempt('authenticated','00000000-0000-0000-0000-0000000000c1','select age_range from public.profiles','raw age_range column (revoked by 0072)');
select pg_temp.attempt('authenticated','00000000-0000-0000-0000-0000000000c1','select id from public.profile_photos','photo policy still evaluates');
select pg_temp.attempt('anon',null,'select id from public.profiles','anon reads profiles');
select pg_temp.attempt('anon',null,'select * from public.my_phone()','anon calls my_phone');
select pg_temp.attempt('anon',null,'select * from public.browse_preview_cards(4)','anon preview cards (must stay allowed)');
select pg_temp.attempt('service_role',null,'select phone from public.profiles','service role reads phone (must stay allowed)');

create temp table expected(step text, outcome text);
insert into expected values
 ('member reads another phone','denied'),('member reads OWN phone column directly','denied'),
 ('select * on profiles','denied'),('filter by phone (enumeration)','denied'),('order by phone','denied'),
 ('returning phone','denied'),('aggregate on phone','denied'),('permitted columns','allowed'),
 ('photo policy still evaluates','allowed'),('anon reads profiles','denied'),('anon calls my_phone','denied'),
 ('raw age_range column (revoked by 0072)','denied'),('anon preview cards (must stay allowed)','allowed'),('service role reads phone (must stay allowed)','allowed');
select r.step, r.outcome, e.outcome as expected, case when r.outcome=e.outcome then 'ok' else 'MISMATCH' end as verdict
from probe_result r join expected e using (step) order by 1;
do $$ begin
  if exists (select 1 from probe_result r join expected e using (step) where r.outcome<>e.outcome)
     or (select count(*) from probe_result) <> (select count(*) from expected) then
    raise exception 'effective permissions differ from expected';
  end if;
end $$;

-- my_phone() returns only the caller's own number, and only for the caller
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c1',true);
select 'my_phone for C' as step, phone from public.my_phone();
do $$ declare n int; begin
  select count(*) into n from public.my_phone() where phone <> '+15550000003';
  if n <> 0 then raise exception 'my_phone leaked another number'; end if;
end $$;
reset role;
rollback;
