-- Effective probe for 0070 and 0071 (throwaway Postgres only). Run after the repo
-- migrations (which include both). 10 = not looking + admin-resolved request: stays visible.
-- Rolled back at the end.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email)
select ('00000000-0000-0000-0000-0000000001' || lpad(n::text,2,'0'))::uuid, 'v' || n || '@example.test' from generate_series(1,10) n;
insert into age_confirmations select id from auth.users where email like 'v%@example.test';
-- 01 viewer, 02 not looking/no tie, 03 not looking + pending request from viewer, 04 not looking + pending to viewer,
-- 05 not looking + accepted, 06 not looking + declined, 07 looking, 08 not looking + blocked, 09 admin
update profiles set name = 'P' || right(id::text,2), is_looking = (right(id::text,2) in ('01','07')), age_range='31-35',
  hidden_fields = case when right(id::text,2) in ('02','05','07') then array['age_range'] else '{}' end
 where id::text like '00000000-0000-0000-0000-0000000001%';
update profiles set is_admin = true where id = '00000000-0000-0000-0000-000000000109';
insert into connect_requests(requester_id,recipient_id,status) values
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000103','pending'),
 ('00000000-0000-0000-0000-000000000104','00000000-0000-0000-0000-000000000101','pending'),
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000105','accepted'),
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000106','declined'),
 ('00000000-0000-0000-0000-000000000110','00000000-0000-0000-0000-000000000101','admin_resolved');
insert into blocks(blocker_id,blocked_id) values ('00000000-0000-0000-0000-000000000108','00000000-0000-0000-0000-000000000101');
update connect_requests set status='pending' where false;

create temp table seen(viewer text, who text, age text);
grant all on seen to public;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true), set_config('request.jwt.claim.role','authenticated',true);
insert into seen select 'viewer', right(id::text,2), null from profiles where id::text like '00000000-0000-0000-0000-0000000001%';
update seen s set age = (select age_range from profile_age_ranges a where right(a.id::text,2) = s.who) where true;
reset role;
select who, age from seen order by who;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000109',true);
create temp table admin_seen as select right(id::text,2) as who from profiles where id::text like '00000000-0000-0000-0000-0000000001%';
reset role;

do $$
declare got text; want text;
begin
  select string_agg(who, ',' order by who) into got from seen;
  -- 01 self, 03 and 04 pending ties, 05 accepted, 07 looking. Not 02 (stranger), 06 (declined), 08 (blocked), 09 (admin: looking=false, no tie).
  want := '01,03,04,05,07,10';
  if got <> want then raise exception 'viewer sees % but expected %', got, want; end if;
  if (select count(*) from admin_seen) <> 10 then raise exception 'admin should see all ten'; end if;
  -- age ranges by context: 05 hid it but is an accepted connection -> real; 07 hid it and is a stranger -> ''; 03 shows it -> real; 01 own -> real
  if (select age from seen where who='05') <> '31-35' then raise exception 'accepted connection should see real age'; end if;
  if (select age from seen where who='07') <> '' then raise exception 'stranger must not see a hidden age'; end if;
  if (select age from seen where who='03') <> '31-35' then raise exception 'unhidden age should show'; end if;
  if (select age from seen where who='01') <> '31-35' then raise exception 'own age should show'; end if;
end $$;
rollback;
select 'visibility probe passed' as result;
