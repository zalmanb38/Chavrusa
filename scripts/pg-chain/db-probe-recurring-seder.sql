-- Probe for 0063 (throwaway DB only). Rolled back at the end.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000f1','f1@example.test'),('00000000-0000-0000-0000-0000000000f2','f2@example.test'),('00000000-0000-0000-0000-0000000000f3','f3@example.test');
insert into age_confirmations(user_id) select id from auth.users where email in ('f1@example.test','f2@example.test','f3@example.test');
insert into connect_requests(id,requester_id,recipient_id,status) values
 ('ffffffff-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000f2','accepted'),
 ('ffffffff-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000f3','pending');
create temp table r(step text, ok boolean); grant all on r to public;
create or replace function pg_temp.try(stmt text, who text, step text, expect_err text) returns void language plpgsql as $$
declare e text := ''; begin
  perform set_config('request.jwt.claim.sub', who, true);
  execute 'set local role authenticated';
  begin execute stmt; exception when others then e := sqlerrm; end;
  execute 'reset role';
  insert into r values (step, case when expect_err = '' then e = '' else e = expect_err end);
end $$;
select pg_temp.try($q$select public.recurring_seder_save('ffffffff-0000-0000-0000-000000000001','America/New_York',1,'20:00',60,(now() at time zone 'America/New_York')::date)$q$, '00000000-0000-0000-0000-0000000000f1','participant creates','');
select pg_temp.try($q$select public.recurring_seder_save('ffffffff-0000-0000-0000-000000000001','America/New_York',1,'21:00',60,(now() at time zone 'America/New_York')::date)$q$, '00000000-0000-0000-0000-0000000000f2','other participant edits','');
select pg_temp.try($q$select public.recurring_seder_save('ffffffff-0000-0000-0000-000000000001','America/New_York',1,'20:00',60,current_date)$q$, '00000000-0000-0000-0000-0000000000f3','stranger refused','not_found');
select pg_temp.try($q$select public.recurring_seder_save('ffffffff-0000-0000-0000-000000000002','America/New_York',1,'20:00',60,current_date)$q$, '00000000-0000-0000-0000-0000000000f1','pending connection refused','not_found');
select pg_temp.try($q$select public.recurring_seder_save('ffffffff-0000-0000-0000-000000000001','Mars/Phobos',1,'20:00',60,current_date)$q$, '00000000-0000-0000-0000-0000000000f1','bad zone','invalid_zone');
select pg_temp.try($q$select public.recurring_seder_save('ffffffff-0000-0000-0000-000000000001','America/New_York',9,'20:00',60,current_date)$q$, '00000000-0000-0000-0000-0000000000f1','bad weekday','invalid_schedule');
select pg_temp.try($q$select public.recurring_seder_save('ffffffff-0000-0000-0000-000000000001','America/New_York',1,'20:00',10,current_date)$q$, '00000000-0000-0000-0000-0000000000f1','bad length','invalid_schedule');
select pg_temp.try($q$insert into public.recurring_sedarim(connect_request_id,created_by,zone,weekday,start_local,minutes,starts_on) values ('ffffffff-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000f1','UTC',1,'20:00',60,current_date)$q$, '00000000-0000-0000-0000-0000000000f1','direct insert denied','permission denied for table recurring_sedarim');
do $$ declare sid uuid; d date; begin
  select id into sid from public.recurring_sedarim;
  -- next Monday (weekday 1) in New York
  d := (now() at time zone 'America/New_York')::date; while extract(dow from d) <> 1 loop d := d + 1; end loop;
  perform pg_temp.try(format('select public.recurring_seder_exception(%L,%L,''skip'')', sid, d), '00000000-0000-0000-0000-0000000000f2','skip a week','');
  perform pg_temp.try(format('select public.recurring_seder_exception(%L,%L,''skip'')', sid, d + 1), '00000000-0000-0000-0000-0000000000f2','wrong weekday refused','invalid_date');
  perform pg_temp.try(format('select public.recurring_seder_exception(%L,%L,''move'',%L)', sid, d + 7, ((d + 7)::timestamp at time zone 'America/New_York') + interval '1 day 20 hours'), '00000000-0000-0000-0000-0000000000f1','move a week','');
  perform pg_temp.try(format('select public.recurring_seder_exception(%L,%L,''move'',%L)', sid, d + 14, ((d + 14)::timestamp at time zone 'America/New_York') + interval '30 days'), '00000000-0000-0000-0000-0000000000f1','far move refused','invalid_move');
  perform pg_temp.try(format('select public.recurring_seder_exception(%L,%L,''clear'')', sid, d), '00000000-0000-0000-0000-0000000000f1','clear skip','');
  perform pg_temp.try(format('select public.recurring_seder_pause(%L,%L)', sid, d + 21), '00000000-0000-0000-0000-0000000000f1','pause','');
  perform pg_temp.try(format('select public.recurring_seder_pause(%L,null)', sid), '00000000-0000-0000-0000-0000000000f2','resume','');
  perform pg_temp.try(format('select public.recurring_seder_pause(%L,%L)', sid, current_date - 5), '00000000-0000-0000-0000-0000000000f1','past pause refused','invalid_date');
  perform pg_temp.try(format('select public.recurring_seder_end(%L)', sid), '00000000-0000-0000-0000-0000000000f3','stranger cannot end','not_found');
  -- reads: participant sees, stranger does not
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f2',true); execute 'set local role authenticated';
  insert into r select 'participant reads series', count(*)=1 from public.recurring_sedarim;
  insert into r select 'participant reads exceptions', count(*)=1 from public.recurring_seder_exceptions;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f3',true); execute 'set local role authenticated';
  insert into r select 'stranger reads nothing', count(*)=0 from public.recurring_sedarim;
  execute 'reset role';
  perform pg_temp.try(format('select public.recurring_seder_end(%L)', sid), '00000000-0000-0000-0000-0000000000f1','end series','');
  perform pg_temp.try('select public.recurring_seder_save(''ffffffff-0000-0000-0000-000000000001'',''Asia/Jerusalem'',3,''19:30'',45,(now() at time zone ''Asia/Jerusalem'')::date)', '00000000-0000-0000-0000-0000000000f2','new series after end','');
  -- suspended member refused
  update profiles set suspended = true where id = '00000000-0000-0000-0000-0000000000f1';
  perform pg_temp.try('select public.recurring_seder_save(''ffffffff-0000-0000-0000-000000000001'',''UTC'',2,''10:00'',30,current_date)', '00000000-0000-0000-0000-0000000000f2','suspended party blocks changes','not_allowed');
end $$;
do $$ declare bad text; begin
  select string_agg(step, '; ') into bad from r where not ok;
  if bad is not null then raise exception 'failed: %', bad; end if;
  if (select count(*) from r) < 20 then raise exception 'too few checks: %', (select count(*) from r); end if;
end $$;
rollback;
select 'recurring seder probe passed' as result;
