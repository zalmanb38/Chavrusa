-- Real-schema probe for 0055/0056 (throwaway DB only). Rolled back at the end.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000e1','e1@example.test'),('00000000-0000-0000-0000-0000000000e2','e2@example.test'),('00000000-0000-0000-0000-0000000000e9','e9@example.test');
insert into age_confirmations(user_id) select id from auth.users where email in ('e1@example.test','e2@example.test','e9@example.test');
update profiles set is_admin = true where id = '00000000-0000-0000-0000-0000000000e9';
update profiles set suspended = true where id = '00000000-0000-0000-0000-0000000000e1';
insert into connect_requests(id,requester_id,recipient_id,status) values ('dddddddd-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000e2','accepted');
insert into messages(connect_request_id,sender_id,body) values ('dddddddd-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000e2','secret');
create temp table out(step text, v text); grant all on out to public;
-- a SUSPENDED member can still file a safety report (policy: existing limits only)
set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',true);
insert into reports(id,reporter_id,reported_id,reason,connect_request_id) values ('eeeeeeee-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000e2','concern about this member','dddddddd-0000-0000-0000-000000000001');
insert into out select 'suspended member filed report', 'ok';
reset role;
-- admin sees the thread while the report is open
set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e9',true);
insert into out select 'admin reads thread (open)', count(*)::text from messages;
select admin_dismiss_report('eeeeeeee-0000-0000-0000-000000000001');
insert into out select 'admin reads thread (dismissed)', count(*)::text from messages;
insert into out select 'admin still sees request details', count(*)::text from connect_requests;
select admin_reopen_report('eeeeeeee-0000-0000-0000-000000000001','new evidence received by email');
insert into out select 'admin reads thread (reopened)', count(*)::text from messages;
reset role;
insert into out select 'audit rows', count(*)::text from admin_actions where action='report_reopen';
do $$ begin
 if (select v from out where step='admin reads thread (open)')<>'1' then raise exception 'open should expose thread'; end if;
 if (select v from out where step='admin reads thread (dismissed)')<>'0' then raise exception 'dismissed must hide thread'; end if;
 if (select v from out where step='admin still sees request details')<>'1' then raise exception 'request details should stay visible'; end if;
 if (select v from out where step='admin reads thread (reopened)')<>'1' then raise exception 'reopen should expose thread'; end if;
 if (select v from out where step='audit rows')<>'1' then raise exception 'audit row missing'; end if;
end $$;
rollback;
select 'report lifecycle probe passed' as result;
