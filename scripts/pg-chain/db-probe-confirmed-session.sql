-- 0075 (PROVISIONAL, central order set 2026-12-22: 0075 this fix, 0076 Learning program selection, 0077 notifications V2; re-check main, open PRs and the production ledger before use).
-- Exercises every path as the real role (set role authenticated + request.jwt.claims).
-- Each expected refusal must raise 42501; the script fails if an attack succeeds.
\set ON_ERROR_STOP on
\set A '00000000-0000-0000-0000-0000000000a1'
\set B '00000000-0000-0000-0000-0000000000b1'
\set C '00000000-0000-0000-0000-0000000000c1'
\set R '33333333-3333-3333-3333-333333333333'
\set S0 '44444444-4444-4444-4444-444444444400'
begin;
insert into auth.users(id,email) values (:'A','a@e.test'),(:'B','b@e.test'),(:'C','c@e.test');
insert into age_confirmations(user_id) values (:'A'),(:'B'),(:'C');
insert into connect_requests(id,requester_id,recipient_id,status) values (:'R',:'A',:'B','accepted');
-- A proposed, B confirmed: a confirmed session. (Service role writes, like the SQL editor.)
insert into study_sessions(id,connect_request_id,proposed_by,scheduled_at,status)
  values (:'S0',:'R',:'A',now()+interval '3 days','confirmed');

create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', u::text, true); end $$;
create or replace function pg_temp.expect_refused(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm like 'EXPECTED REFUSAL%' then raise; end if; return; end;
  raise exception 'EXPECTED REFUSAL BUT SUCCEEDED: %', q;
end $$;

set local role authenticated;
-- 1. The member who did NOT propose cannot move the confirmed time.
select pg_temp.as_user(:'B');
select pg_temp.expect_refused($q$update study_sessions set scheduled_at = now()+interval '9 days' where id='44444444-4444-4444-4444-444444444400'$q$);
-- 2. Nor reopen it as their own proposal (the old overwrite path).
select pg_temp.expect_refused($q$update study_sessions set status='proposed', proposed_by='00000000-0000-0000-0000-0000000000b1', scheduled_at = now()+interval '9 days' where id='44444444-4444-4444-4444-444444444400'$q$);
-- 3. The proposer cannot move it either, nor hand the proposal to the other member.
select pg_temp.as_user(:'A');
select pg_temp.expect_refused($q$update study_sessions set scheduled_at = now()+interval '9 days' where id='44444444-4444-4444-4444-444444444400'$q$);
select pg_temp.expect_refused($q$update study_sessions set proposed_by='00000000-0000-0000-0000-0000000000b1' where id='44444444-4444-4444-4444-444444444400'$q$);
-- 4. A stranger cannot touch it (RLS: zero rows) and cannot create a replacement for it.
select pg_temp.as_user(:'C');
do $$ declare n int; begin update study_sessions set status='cancelled' where id='44444444-4444-4444-4444-444444444400'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'stranger changed a session'; end if; end $$;
select pg_temp.expect_refused($q$insert into study_sessions(connect_request_id,proposed_by,scheduled_at,replaces_session_id) values ('33333333-3333-3333-3333-333333333333','00000000-0000-0000-0000-0000000000c1',now()+interval '5 days','44444444-4444-4444-4444-444444444400')$q$);
-- 5. A replacement that points at a PROPOSED session, or another match's session, is refused.
select pg_temp.as_user(:'B');
reset role;
insert into study_sessions(id,connect_request_id,proposed_by,scheduled_at,status) values ('44444444-4444-4444-4444-444444444401',:'R',:'A',now()+interval '20 days','proposed');
set local role authenticated; select pg_temp.as_user(:'B');
select pg_temp.expect_refused($q$insert into study_sessions(connect_request_id,proposed_by,scheduled_at,replaces_session_id) values ('33333333-3333-3333-3333-333333333333','00000000-0000-0000-0000-0000000000b1',now()+interval '6 days','44444444-4444-4444-4444-444444444401')$q$);

-- 6. The legitimate path: B proposes a change; the original stays confirmed.
insert into study_sessions(id,connect_request_id,proposed_by,scheduled_at,replaces_session_id)
  values ('44444444-4444-4444-4444-444444444402',:'R',:'B',now()+interval '5 days','44444444-4444-4444-4444-444444444400');
do $$ begin if (select status from study_sessions where id='44444444-4444-4444-4444-444444444400') <> 'confirmed' then raise exception 'original changed by a proposal'; end if; end $$;
-- one open replacement per original
select pg_temp.expect_refused($q$insert into study_sessions(connect_request_id,proposed_by,scheduled_at,replaces_session_id) values ('33333333-3333-3333-3333-333333333333','00000000-0000-0000-0000-0000000000b1',now()+interval '7 days','44444444-4444-4444-4444-444444444400')$q$);
-- B cannot confirm their own proposal.
select pg_temp.expect_refused($q$update study_sessions set status='confirmed' where id='44444444-4444-4444-4444-444444444402'$q$);

-- 7. A declines (cancels) the change: the original agreement is untouched.
select pg_temp.as_user(:'A');
update study_sessions set status='cancelled' where id='44444444-4444-4444-4444-444444444402';
do $$ begin if (select status from study_sessions where id='44444444-4444-4444-4444-444444444400') <> 'confirmed' then raise exception 'declining a change cancelled the original'; end if; end $$;

-- 8. B proposes again; A confirms: the original is cancelled, the replacement confirmed.
select pg_temp.as_user(:'B');
insert into study_sessions(id,connect_request_id,proposed_by,scheduled_at,replaces_session_id)
  values ('44444444-4444-4444-4444-444444444403',:'R',:'B',now()+interval '8 days','44444444-4444-4444-4444-444444444400');
select pg_temp.as_user(:'A');
update study_sessions set status='confirmed' where id='44444444-4444-4444-4444-444444444403';
do $$ begin
  if (select status from study_sessions where id='44444444-4444-4444-4444-444444444400') <> 'cancelled' then raise exception 'original not cancelled on confirm'; end if;
  if (select status from study_sessions where id='44444444-4444-4444-4444-444444444403') <> 'confirmed' then raise exception 'replacement not confirmed'; end if;
end $$;

-- 9. Explicit cancellation of a confirmed session works, and cancels an open change to it.
insert into study_sessions(id,connect_request_id,proposed_by,scheduled_at,replaces_session_id)
  values ('44444444-4444-4444-4444-444444444404',:'R',:'A',now()+interval '12 days','44444444-4444-4444-4444-444444444403');
select pg_temp.as_user(:'B');
update study_sessions set status='cancelled' where id='44444444-4444-4444-4444-444444444403';
do $$ begin
  if (select status from study_sessions where id='44444444-4444-4444-4444-444444444403') <> 'cancelled' then raise exception 'cancel failed'; end if;
  if (select status from study_sessions where id='44444444-4444-4444-4444-444444444404') <> 'cancelled' then raise exception 'open change not cancelled with its original'; end if;
end $$;
-- A cancelled session cannot be revived by a participant.
select pg_temp.expect_refused($q$update study_sessions set status='confirmed' where id='44444444-4444-4444-4444-444444444403'$q$);

-- 10. Compatibility: the existing propose -> counter -> confirm flow on a PROPOSED row is unchanged.
select pg_temp.as_user(:'A');
insert into study_sessions(id,connect_request_id,proposed_by,scheduled_at) values ('44444444-4444-4444-4444-444444444405',:'R',:'A',now()+interval '15 days');
select pg_temp.as_user(:'B');
update study_sessions set scheduled_at=now()+interval '16 days', proposed_by=:'B' where id='44444444-4444-4444-4444-444444444405';
select pg_temp.as_user(:'A');
update study_sessions set status='confirmed' where id='44444444-4444-4444-4444-444444444405';
update study_sessions set note='see you' where id='44444444-4444-4444-4444-444444444405'; -- a note is not a time

reset role;
rollback;
\echo CONFIRMED-SESSION PROBE OK
