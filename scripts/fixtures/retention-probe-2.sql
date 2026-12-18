-- Synthetic probe for 0068 (throwaway Postgres only; rolled back). Run after 0066, 0067 and 0068.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000008a1','a@example.test'),
 ('00000000-0000-0000-0000-0000000008b1','b@example.test'),
 ('00000000-0000-0000-0000-0000000008c1','c@example.test'),
 ('00000000-0000-0000-0000-0000000008d1','d@example.test'),
 ('00000000-0000-0000-0000-0000000008e1','admin@example.test');
insert into age_confirmations select id from auth.users where email like '%@example.test' and id::text like '%0008%';
update profiles set name='A' where id='00000000-0000-0000-0000-0000000008a1';
update profiles set name='B' where id='00000000-0000-0000-0000-0000000008b1';
update profiles set name='C' where id='00000000-0000-0000-0000-0000000008c1';
update profiles set name='D' where id='00000000-0000-0000-0000-0000000008d1';
alter table profiles disable trigger profiles_protect_privileged;
update profiles set is_admin=true where id='00000000-0000-0000-0000-0000000008e1';
alter table profiles enable trigger profiles_protect_privileged;
insert into connect_requests(id,requester_id,recipient_id,status) values
 ('88888888-8888-8888-8888-888888888881','00000000-0000-0000-0000-0000000008a1','00000000-0000-0000-0000-0000000008b1','accepted'),
 ('88888888-8888-8888-8888-888888888882','00000000-0000-0000-0000-0000000008c1','00000000-0000-0000-0000-0000000008d1','accepted');
insert into study_sessions(connect_request_id,proposed_by,scheduled_at,status,note) values
 ('88888888-8888-8888-8888-888888888881','00000000-0000-0000-0000-0000000008a1',now()-interval '4 days','confirmed','');

-- 1. simultaneous deletion of both members in ONE statement must succeed and leave no history
delete from auth.users where id in ('00000000-0000-0000-0000-0000000008a1','00000000-0000-0000-0000-0000000008b1');
do $$ declare n int; begin
  select count(*) into n from public.session_history where member_id in ('00000000-0000-0000-0000-0000000008a1','00000000-0000-0000-0000-0000000008b1');
  if n <> 0 then raise exception 'history should be gone for both deleted members, got %', n; end if;
end $$;

-- 2. evidence on member leave: C reports D; D leaves
insert into messages(connect_request_id,sender_id,body) values
 ('88888888-8888-8888-8888-888888888882','00000000-0000-0000-0000-0000000008c1','hello from c'),
 ('88888888-8888-8888-8888-888888888882','00000000-0000-0000-0000-0000000008d1','abusive from d');
alter table reports disable trigger limit_reports_per_day;
insert into reports(id,reporter_id,reported_id,reason,connect_request_id) values
 ('99999999-9999-9999-9999-999999999991','00000000-0000-0000-0000-0000000008c1','00000000-0000-0000-0000-0000000008d1','abuse','88888888-8888-8888-8888-888888888882');
delete from auth.users where id='00000000-0000-0000-0000-0000000008d1';
do $$ declare n int; t text; begin
  select count(*) into n from public.report_evidence where report_id='99999999-9999-9999-9999-999999999991';
  if n <> 2 then raise exception 'expected 2 evidence rows after leave, got %', n; end if;
  select count(*) into n from public.report_evidence where sender_role='reported' and body='abusive from d';
  if n <> 1 then raise exception 'reported sender role/body missing'; end if;
  select string_agg(column_name, ',') into t from information_schema.columns where table_schema='public' and table_name='report_evidence';
  if t ~ 'sender_id|name|user' then raise exception 'evidence has identifying columns: %', t; end if;
  select count(*) into n from public.reports where id='99999999-9999-9999-9999-999999999991' and reported_id is null and reported_label='D';
  if n <> 1 then raise exception 'report should survive with null reported and label'; end if;
end $$;

-- 3. admin-only read of evidence
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000008c1","role":"authenticated"}',true);
do $$ declare n int; begin select count(*) into n from public.report_evidence; if n <> 0 then raise exception 'non-admin sees evidence: %', n; end if; end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000008e1","role":"authenticated"}',true);
do $$ declare n int; begin select count(*) into n from public.report_evidence; if n <> 2 then raise exception 'admin should see 2, got %', n; end if; end $$;
reset role;
set local role anon;
do $$ begin begin perform 1 from public.report_evidence; raise exception 'anon read allowed'; exception when insufficient_privilege then null; end; end $$;
reset role;

-- 4. evidence on unmatch: E-less pair: reuse C with a new member
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000008f1','f@example.test');
insert into age_confirmations values ('00000000-0000-0000-0000-0000000008f1');
insert into connect_requests(id,requester_id,recipient_id,status) values
 ('88888888-8888-8888-8888-888888888883','00000000-0000-0000-0000-0000000008c1','00000000-0000-0000-0000-0000000008f1','accepted');
insert into messages(connect_request_id,sender_id,body) values ('88888888-8888-8888-8888-888888888883','00000000-0000-0000-0000-0000000008f1','msg f');
insert into reports(id,reporter_id,reported_id,reason,connect_request_id) values
 ('99999999-9999-9999-9999-999999999992','00000000-0000-0000-0000-0000000008c1','00000000-0000-0000-0000-0000000008f1','abuse2','88888888-8888-8888-8888-888888888883');
delete from connect_requests where id='88888888-8888-8888-8888-888888888883';
do $$ declare n int; begin
  select count(*) into n from public.report_evidence where report_id='99999999-9999-9999-9999-999999999992';
  if n <> 1 then raise exception 'unmatch should keep 1 evidence row, got %', n; end if;
end $$;

-- 5. purge
select set_config('app.report_review','on',true);
update reports set status='dismissed', reviewed_at=now()-interval '100 days' where id='99999999-9999-9999-9999-999999999991';
update reports set status='dismissed', reviewed_at=now()-interval '100 days', retention_hold=true where id='99999999-9999-9999-9999-999999999992';
create temp table dry as select * from public.purge_expired_safety_records();
do $$ declare e bigint; r bigint; begin
  select affected into r from dry where kind='reports'; select affected into e from dry where kind='report_evidence';
  if r <> 1 or e <> 2 then raise exception 'dry run expected reports 1 evidence 2, got % %', r, e; end if;
end $$;
select * from public.purge_expired_safety_records(false);
do $$ declare n int; begin
  select count(*) into n from public.report_evidence where report_id='99999999-9999-9999-9999-999999999991'; if n <> 0 then raise exception 'evidence should be purged with report'; end if;
  select count(*) into n from public.report_evidence where report_id='99999999-9999-9999-9999-999999999992'; if n <> 1 then raise exception 'held report evidence must survive'; end if;
  select count(*) into n from public.reports where id='99999999-9999-9999-9999-999999999992'; if n <> 1 then raise exception 'held report must survive'; end if;
  select count(*) into n from public.retention_purge_log; if n <> 2 then raise exception 'expected 2 log rows, got %', n; end if;
end $$;

-- 6. over-limit guard: 101 expired reports, real run must raise and delete nothing
insert into reports(reporter_id,reported_id,reason,status,created_at,reviewed_at)
 select '00000000-0000-0000-0000-0000000008c1','00000000-0000-0000-0000-0000000008f1','bulk '||g,'dismissed',now()-interval '200 days',now()-interval '150 days' from generate_series(1,101) g;
do $$ declare n int; blocked boolean := false; begin
  begin perform * from public.purge_expired_safety_records(false);
  exception when others then if sqlerrm like 'purge_over_limit%' then blocked := true; else raise; end if; end;
  if not blocked then raise exception 'limit not enforced'; end if;
  select count(*) into n from public.reports where reason like 'bulk %'; if n <> 101 then raise exception 'rows were deleted despite guard: %', n; end if;
end $$;
-- anon / authenticated cannot run the purge
do $$ begin
  if has_function_privilege('anon','public.purge_expired_safety_records(boolean)','execute')
     or has_function_privilege('authenticated','public.purge_expired_safety_records(boolean)','execute') then raise exception 'purge exposed'; end if;
end $$;
rollback;
select 'probe 0068 passed' as result;
