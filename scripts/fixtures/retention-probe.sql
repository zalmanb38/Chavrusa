-- Synthetic probe for 0066a and 0066b (throwaway Postgres only; rolled back).
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000007a1','leaver@example.test'),
 ('00000000-0000-0000-0000-0000000007b1','stayer@example.test'),
 ('00000000-0000-0000-0000-0000000007c1','other@example.test');
insert into age_confirmations select id from auth.users where email in ('leaver@example.test','stayer@example.test','other@example.test');
update profiles set name='Leaver' where id='00000000-0000-0000-0000-0000000007a1';
update profiles set name='Stayer' where id='00000000-0000-0000-0000-0000000007b1';
insert into connect_requests(id,requester_id,recipient_id,status) values
 ('77777777-7777-7777-7777-777777777771','00000000-0000-0000-0000-0000000007a1','00000000-0000-0000-0000-0000000007b1','accepted'),
 ('77777777-7777-7777-7777-777777777772','00000000-0000-0000-0000-0000000007c1','00000000-0000-0000-0000-0000000007a1','accepted');
insert into study_sessions(connect_request_id,proposed_by,scheduled_at,status,note) values
 ('77777777-7777-7777-7777-777777777771','00000000-0000-0000-0000-0000000007a1',now()-interval '10 days','confirmed','PRIVATE NOTE'),
 ('77777777-7777-7777-7777-777777777771','00000000-0000-0000-0000-0000000007b1',now()-interval '3 days','confirmed',''),
 ('77777777-7777-7777-7777-777777777771','00000000-0000-0000-0000-0000000007a1',now()+interval '3 days','confirmed',''),
 ('77777777-7777-7777-7777-777777777771','00000000-0000-0000-0000-0000000007a1',now()-interval '20 days','cancelled',''),
 ('77777777-7777-7777-7777-777777777771','00000000-0000-0000-0000-0000000007b1',now()-interval '5 days','proposed',''),
 ('77777777-7777-7777-7777-777777777772','00000000-0000-0000-0000-0000000007c1',now()-interval '2 days','confirmed','');
insert into recurring_sedarim(connect_request_id,created_by,zone,weekday,start_local,minutes,starts_on)
 values ('77777777-7777-7777-7777-777777777771','00000000-0000-0000-0000-0000000007a1','America/New_York',2,'20:00',60,current_date-30);
alter table reports disable trigger limit_reports_per_day;
-- reports: leaver reported by stayer (dismissed 100 days ago), and leaver reported someone (open)
insert into reports(reporter_id,reported_id,reason,status,created_at,reviewed_at) values
 ('00000000-0000-0000-0000-0000000007b1','00000000-0000-0000-0000-0000000007a1','old resolved','dismissed',now()-interval '120 days',now()-interval '100 days'),
 ('00000000-0000-0000-0000-0000000007b1','00000000-0000-0000-0000-0000000007a1','recent resolved','dismissed',now()-interval '20 days',now()-interval '10 days');
insert into reports(reporter_id,reported_id,reason,status) values
 ('00000000-0000-0000-0000-0000000007a1','00000000-0000-0000-0000-0000000007b1','open one','open');
-- contact messages from the leaver: one handled, one not; plus an old handled stranger one and a held one
insert into contact_messages(name,email,topic,message,user_id,handled) values
 ('Leaver','leaver@example.test','general','handled msg','00000000-0000-0000-0000-0000000007a1',true),
 ('Leaver','leaver@example.test','general','unhandled msg','00000000-0000-0000-0000-0000000007a1',false);
update contact_messages set handled_at = now() - interval '100 days' where message='handled msg';
insert into contact_messages(name,email,topic,message,handled,handled_at) values
 ('Stranger','s@example.test','general','old handled',true,now()-interval '100 days'),
 ('Held','h@example.test','general','held old',true,now()-interval '100 days');
update contact_messages set retention_hold=true where message='held old';

delete from auth.users where id='00000000-0000-0000-0000-0000000007a1';

do $$
declare n int; t text;
begin
  -- 0066a: stayer keeps exactly: 2 past confirmed sessions? (only those with the leaver) = 2, plus 1 recurring
  select count(*) into n from public.session_history where member_id='00000000-0000-0000-0000-0000000007b1' and kind='session';
  if n <> 2 then raise exception 'expected 2 kept sessions, got %', n; end if;
  select count(*) into n from public.session_history where member_id='00000000-0000-0000-0000-0000000007b1' and kind='recurring';
  if n <> 1 then raise exception 'expected 1 kept recurring series, got %', n; end if;
  select count(*) into n from public.session_history where member_id='00000000-0000-0000-0000-0000000007c1';
  if n <> 1 then raise exception 'other member should keep their own past session, got %', n; end if;
  -- nothing identifying the leaver or the note in the history table
  select string_agg(column_name, ',') into t from information_schema.columns where table_schema='public' and table_name='session_history';
  if t ~ 'note|name|partner|email' then raise exception 'history has identifying columns: %', t; end if;
  select count(*) into n from public.study_sessions; if n <> 0 then raise exception 'sessions should be gone'; end if;

  -- 0066b: reports survive with ids nulled and a name snapshot
  select count(*) into n from public.reports where reported_id is null and reported_label='Leaver'; if n <> 2 then raise exception 'reports about leaver: %', n; end if;
  select count(*) into n from public.reports where reporter_id is null and reporter_label='Leaver' and status='open'; if n <> 1 then raise exception 'open report by leaver: %', n; end if;
  -- contact messages: handled one blanked, unhandled keeps email until handled
  select count(*) into n from public.contact_messages where message='handled msg' and name='' and email='' and user_id is null; if n<>1 then raise exception 'handled msg not blanked'; end if;
  select count(*) into n from public.contact_messages where message='unhandled msg' and email='leaver@example.test' and former_member; if n<>1 then raise exception 'unhandled msg should keep email'; end if;
end $$;

update public.contact_messages set handled = true where message='unhandled msg';
do $$ declare n int; begin
  select count(*) into n from public.contact_messages where message='unhandled msg' and name='' and email='' and handled_at is not null;
  if n<>1 then raise exception 'unhandled msg should be blanked once handled'; end if;
end $$;

-- purge: dry run counts, deletes nothing; real run deletes only expired, un-held, resolved
create temp table dry as select * from public.purge_expired_safety_records();
do $$ declare r bigint; c bigint; n int; begin
  select affected into r from dry where kind='reports'; select affected into c from dry where kind='contact_messages';
  if r <> 1 then raise exception 'dry run reports expected 1, got %', r; end if;
  if c <> 2 then raise exception 'dry run contact expected 2 (handled msg + old handled), got %', c; end if;
  select count(*) into n from public.reports; if n <> 3 then raise exception 'dry run must delete nothing'; end if;
end $$;
select * from public.purge_expired_safety_records(false);
do $$ declare n int; begin
  select count(*) into n from public.reports; if n <> 2 then raise exception 'expected 2 reports left (recent resolved, open), got %', n; end if;
  select count(*) into n from public.reports where status='open'; if n <> 1 then raise exception 'open report must survive'; end if;
  select count(*) into n from public.contact_messages where message='held old'; if n <> 1 then raise exception 'held message must survive'; end if;
  select count(*) into n from public.contact_messages where message='unhandled msg'; if n <> 1 then raise exception 'recently handled message must survive'; end if;
end $$;
rollback;
select 'retention probe passed' as result;
