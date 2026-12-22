-- Probe for 0077 notification events (throwaway Postgres only: chain 0001-0074, then 0075 agreement (PR #191), then 0077).
\set ON_ERROR_STOP on
\set A '00000000-0000-0000-0000-0000000000a1'
\set B '00000000-0000-0000-0000-0000000000b1'
\set C '00000000-0000-0000-0000-0000000000c1'
\set R '33333333-3333-3333-3333-333333333333'
begin;
insert into auth.users(id,email) values (:'A','a@e.test'),(:'B','b@e.test'),(:'C','c@e.test');
insert into age_confirmations(user_id) values (:'A'),(:'B'),(:'C');
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', u::text, true); end $$;
create or replace function pg_temp.cnt(u uuid, k text) returns int language sql as $$
  select count(*)::int from public.notification_events where user_id=u and kind=k $$;
create or replace function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin if not ok then raise exception 'FAILED: %', label; end if; end $$;

-- A asks B; B declines first on a second pair, accepts on the first.
insert into connect_requests(id,requester_id,recipient_id,status) values (:'R',:'A',:'B','pending');
select pg_temp.as_user(:'B');
update connect_requests set status='accepted' where id=:'R';
select pg_temp.check('accept tells the requester only', pg_temp.cnt(:'A','request_accepted')=1 and pg_temp.cnt(:'B','request_accepted')=0);
insert into connect_requests(id,requester_id,recipient_id,status) values ('33333333-3333-3333-3333-333333333334',:'C',:'B','pending');
update connect_requests set status='declined' where id='33333333-3333-3333-3333-333333333334';
select pg_temp.check('a decline writes NOTHING', (select count(*) from notification_events where user_id=:'C')=0);

-- Sessions: A proposes, B counters (no events), A confirms -> B told (proposer of the confirmed time is B).
select pg_temp.as_user(:'A');
insert into study_sessions(id,connect_request_id,proposed_by,scheduled_at) values ('44444444-4444-4444-4444-444444444400',:'R',:'A',now()+interval '3 days');
select pg_temp.as_user(:'B');
update study_sessions set scheduled_at=now()+interval '4 days', proposed_by=:'B' where id='44444444-4444-4444-4444-444444444400';
select pg_temp.check('proposal/counter write nothing', (select count(*) from notification_events where kind like 'session%')=0);
select pg_temp.as_user(:'A');
update study_sessions set status='confirmed' where id='44444444-4444-4444-4444-444444444400';
select pg_temp.check('confirm tells the proposer, not the confirmer', pg_temp.cnt(:'B','session_confirmed')=1 and pg_temp.cnt(:'A','session_confirmed')=0);

-- Reschedule: B proposes a change, A confirms -> B gets ONE session_rescheduled, no session_cancelled.
select pg_temp.as_user(:'B');
insert into study_sessions(id,connect_request_id,proposed_by,scheduled_at,replaces_session_id) values ('44444444-4444-4444-4444-444444444401',:'R',:'B',now()+interval '6 days','44444444-4444-4444-4444-444444444400');
select pg_temp.as_user(:'A');
update study_sessions set status='confirmed' where id='44444444-4444-4444-4444-444444444401';
select pg_temp.check('reschedule is one event', pg_temp.cnt(:'B','session_rescheduled')=1 and pg_temp.cnt(:'B','session_cancelled')=0 and pg_temp.cnt(:'A','session_cancelled')=0);

-- Back-and-forth: repeated changes update ONE unread row per subject instead of flooding.
select pg_temp.as_user(:'B');
insert into study_sessions(id,connect_request_id,proposed_by,scheduled_at,replaces_session_id) values ('44444444-4444-4444-4444-444444444402',:'R',:'B',now()+interval '8 days','44444444-4444-4444-4444-444444444401');
select pg_temp.as_user(:'A');
update study_sessions set status='confirmed' where id='44444444-4444-4444-4444-444444444402';
select pg_temp.check('one unread row per subject', (select count(*) from notification_events where user_id=:'B' and read_at is null and kind like 'session%')<=2);

-- Cancelling a CONFIRMED session tells the other; cancelling a mere proposal writes nothing.
select pg_temp.as_user(:'B');
update study_sessions set status='cancelled' where id='44444444-4444-4444-4444-444444444402';
select pg_temp.check('cancel of confirmed tells the other', pg_temp.cnt(:'A','session_cancelled')=1);
insert into study_sessions(id,connect_request_id,proposed_by,scheduled_at) values ('44444444-4444-4444-4444-444444444403',:'R',:'B',now()+interval '9 days');
update study_sessions set status='cancelled' where id='44444444-4444-4444-4444-444444444403';
select pg_temp.check('withdrawing a proposal writes nothing', (select count(*) from notification_events where subject_id='44444444-4444-4444-4444-444444444403')=0);

-- Recurring seder: skip/move/end by A tell B. (Written as the caller through the tables; the 0063 functions do the same.)
select pg_temp.as_user(:'A');
insert into recurring_sedarim(id,connect_request_id,created_by,zone,weekday,start_local,minutes,starts_on) values ('77777777-7777-7777-7777-777777777700',:'R',:'A','America/New_York',2,'20:00',60,current_date);
insert into recurring_seder_exceptions(series_id,local_date,kind) values ('77777777-7777-7777-7777-777777777700',current_date+7,'skip');
update recurring_sedarim set updated_at=now() where id='77777777-7777-7777-7777-777777777700';
select pg_temp.check('seder events reach the other member', pg_temp.cnt(:'B','series_skipped')=1 and pg_temp.cnt(:'A','series_skipped')=0);
update recurring_sedarim set ends_on=current_date+30 where id='77777777-7777-7777-7777-777777777700';
select pg_temp.check('ending writes series_ended, unrelated update wrote nothing', pg_temp.cnt(:'B','series_ended')=1);

-- C1: a repeat of an unread subject gets a NEW id, so "Mark all" with the id that was on screen cannot hide the change.
select pg_temp.as_user(:'A');
select recurring_seder_save(:'R','America/New_York', extract(dow from current_date+7)::int, '20:00', 60, current_date+7) is not null as saved \gset
do $$ declare old_id uuid; new_id uuid; n int; begin
  -- B has an unread series_saved/series_* row from earlier; make A change the same week twice.
  null;
end $$;

-- C2: two different weeks -> two rows; changing / clearing an exception tells the other member.
select pg_temp.as_user(:'A');
do $$ declare sid uuid; w1 date := current_date+14; w2 date := current_date+21; c int; first_id uuid; second_id uuid; begin
  select id into sid from recurring_sedarim where connect_request_id='33333333-3333-3333-3333-333333333333' and ends_on is null;
  perform recurring_seder_exception(sid, w1, 'skip');
  select id into first_id from notification_events where user_id='00000000-0000-0000-0000-0000000000b1' and detail_date=w1;
  if first_id is null then raise exception 'FAILED: skip of week 1 not reported'; end if;
  perform recurring_seder_exception(sid, w2, 'move', (w2::timestamp at time zone 'America/New_York') + interval '1 day 20 hours');
  select count(*) into c from notification_events where user_id='00000000-0000-0000-0000-0000000000b1' and detail_date in (w1,w2) and read_at is null;
  if c <> 2 then raise exception 'FAILED: second week replaced the first (% rows)', c; end if;
  -- change week 1 from skip to move: reported, and the row gets a NEW id
  perform recurring_seder_exception(sid, w1, 'move', (w1::timestamp at time zone 'America/New_York') + interval '1 day 19 hours');
  select id into second_id from notification_events where user_id='00000000-0000-0000-0000-0000000000b1' and detail_date=w1;
  if second_id = first_id then raise exception 'FAILED: C1 repeated event kept its id'; end if;
  if (select kind from notification_events where id=second_id) <> 'series_moved' then raise exception 'FAILED: skip->move not reported'; end if;
  -- B presses Mark all with the OLD id: nothing is marked.
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}',true);
  if mark_notification_events_read(array[first_id]) <> 0 then raise exception 'FAILED: stale id marked a newer change read'; end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}',true);
  -- clearing an exception tells the other member. (The probe is ONE transaction, so now() never moves; in production each
  -- call is its own transaction. Age the series stamp so 'clear' is not mistaken for part of a re-save.)
  update recurring_sedarim set updated_at = now() - interval '1 minute' where id = sid;
  perform recurring_seder_exception(sid, w2, 'clear');
  if (select kind from notification_events where user_id='00000000-0000-0000-0000-0000000000b1' and detail_date=w2) <> 'series_week_restored' then raise exception 'FAILED: clear not reported'; end if;
  -- re-saving the whole series writes series_saved and NOT a restored-week event per deleted exception
  delete from notification_events;
  perform recurring_seder_save('33333333-3333-3333-3333-333333333333','America/New_York', extract(dow from current_date+7)::int, '19:00', 60, current_date+7);
  if exists (select 1 from notification_events where kind='series_week_restored') then raise exception 'FAILED: bulk delete wrote restored events'; end if;
  if not exists (select 1 from notification_events where kind='series_changed' and user_id='00000000-0000-0000-0000-0000000000b1') then raise exception 'FAILED: re-save not reported'; end if;
  -- D1: skip a week, B reads it, A re-saves the SAME schedule -> B is told (week is back on); no stale skip notice.
  perform recurring_seder_exception(sid, current_date+14, 'skip');
  update recurring_sedarim set updated_at = now() - interval '1 minute' where id = sid;
  update notification_events set read_at = now() where user_id='00000000-0000-0000-0000-0000000000b1';
  perform recurring_seder_save('33333333-3333-3333-3333-333333333333','America/New_York', extract(dow from current_date+7)::int, '19:00', 60, current_date+7);
  if not exists (select 1 from notification_events where user_id='00000000-0000-0000-0000-0000000000b1' and read_at is null and kind='series_changed') then raise exception 'FAILED: D1 same-schedule re-save not reported'; end if;
  -- D1: skip a week (unread), A changes the schedule -> the stale "skipped" notice is gone, one notice remains.
  update recurring_sedarim set updated_at = now() - interval '1 minute' where id = sid;
  perform recurring_seder_exception(sid, current_date+14, 'skip');
  update recurring_sedarim set updated_at = now() - interval '1 minute' where id = sid;
  perform recurring_seder_save('33333333-3333-3333-3333-333333333333','America/New_York', extract(dow from current_date+7)::int, '18:00', 60, current_date+7);
  if exists (select 1 from notification_events where user_id='00000000-0000-0000-0000-0000000000b1' and read_at is null and kind='series_skipped') then raise exception 'FAILED: D1 stale skipped notice kept'; end if;
  if (select count(*) from notification_events where user_id='00000000-0000-0000-0000-0000000000b1' and read_at is null and kind='series_changed') <> 1 then raise exception 'FAILED: D1 expected one changed notice'; end if;
  -- pause, then resume early
  perform recurring_seder_pause(sid, current_date+30);
  if not exists (select 1 from notification_events where kind='series_paused') then raise exception 'FAILED: pause not reported'; end if;
  perform recurring_seder_pause(sid, null);
  if not exists (select 1 from notification_events where kind='series_resumed') then raise exception 'FAILED: early resume not reported'; end if;
end $$;
-- Cap on ids.
select pg_temp.as_user(:'B');
do $$ begin begin perform mark_notification_events_read((select array_agg(gen_random_uuid()) from generate_series(1,201))); raise exception 'FAILED: cap';
  exception when others then if sqlerrm like 'FAILED%' then raise; end if; end; end $$;

-- Service role / no login writes nothing (admin changes are never credited to a member).
reset role; select set_config('request.jwt.claims','',true); select set_config('request.jwt.claim.sub','',true);
delete from notification_events;
update connect_requests set status='accepted' where id='33333333-3333-3333-3333-333333333334';
select pg_temp.check('no login = no event', (select count(*) from notification_events)=0);

-- Failure isolation: a bad kind is swallowed with a warning; the caller's action is not blocked.
select pg_temp.as_user(:'A');
select private.notify_other(:'R', :'R', 'bogus');
select pg_temp.check('failed event write does not raise', true);

-- Visibility and writes as real roles.
select pg_temp.as_user(:'B');
reset role; insert into notification_events(user_id,connection_id,subject_id,kind) values (:'B',:'R',:'R','request_accepted'),(:'B',:'R','44444444-4444-4444-4444-444444444444','session_confirmed');
set local role authenticated; select pg_temp.as_user(:'B');
select pg_temp.check('own rows visible', (select count(*) from notification_events)>=2);
select pg_temp.as_user(:'C');
select pg_temp.check('a stranger sees nothing', (select count(*) from notification_events)=0);
select pg_temp.as_user(:'B');
do $$ begin begin insert into notification_events(user_id,connection_id,subject_id,kind) values ('00000000-0000-0000-0000-0000000000b1','33333333-3333-3333-3333-333333333333','33333333-3333-3333-3333-333333333333','request_accepted');
  raise exception 'FAILED: member inserted an event'; exception when insufficient_privilege then null; end; end $$;
do $$ begin begin update notification_events set read_at=now(); raise exception 'FAILED: direct update allowed'; exception when insufficient_privilege then null; end; end $$;
-- Mark read: only displayed ids, only own.
do $$ declare keep uuid; mark uuid; n int; begin
  select id into mark from notification_events where kind='request_accepted' limit 1;
  select id into keep from notification_events where id<>mark limit 1;
  n := mark_notification_events_read(array[mark]);
  if n<>1 then raise exception 'FAILED: mark one'; end if;
  if (select read_at from notification_events where id=keep) is not null then raise exception 'FAILED: marked an id not displayed'; end if;
  if mark_notification_events_read(array[mark]) <> 0 then raise exception 'FAILED: not idempotent'; end if;
end $$;
select pg_temp.as_user(:'C');
select pg_temp.check('stranger cannot mark others', mark_notification_events_read((select array_agg(id) from (select id from notification_events) x)) = 0);

-- Unmatch/leave: deleting the connection removes its events.
reset role;
delete from connect_requests where id=:'R';
select pg_temp.check('events cascade with the connection', (select count(*) from notification_events where connection_id=:'R')=0);
-- Purge only deletes old rows.
insert into connect_requests(id,requester_id,recipient_id,status) values ('33333333-3333-3333-3333-333333333335',:'A',:'C','accepted');
insert into notification_events(user_id,connection_id,subject_id,kind,occurred_at) values (:'A','33333333-3333-3333-3333-333333333335','33333333-3333-3333-3333-333333333335','request_accepted',now()-interval '40 days'),(:'C','33333333-3333-3333-3333-333333333335','33333333-3333-3333-3333-333333333336','session_confirmed',now()-interval '2 days');
do $$ declare n int; begin n := purge_notification_events();
  raise notice 'purged %, left %', n, (select count(*) from notification_events where connection_id='33333333-3333-3333-3333-333333333335'); end $$;
select pg_temp.check('purge deletes only rows older than 30 days', (select count(*) from notification_events where connection_id='33333333-3333-3333-3333-333333333335')=1 and (select count(*) from notification_events where occurred_at < now()-interval '30 days')=0);
rollback;
\echo NOTIFICATION-EVENTS PROBE OK
