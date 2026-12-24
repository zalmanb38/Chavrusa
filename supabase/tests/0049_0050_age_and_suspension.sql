-- Behaviour test for migrations 0049 (age confirmation) and 0050 (age and
-- suspension enforcement). THROWAWAY Postgres only (full chain plus the
-- auth/storage shim), never production. Synthetic users only.
--
-- Every line prints PASS or FAIL; the run ends with a count and raises if
-- anything failed. Each statement runs as a member inside a rolled-back
-- subtransaction, so the fixtures stay the same for every check.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

-- ─── harness ────────────────────────────────────────────────────────────
create temp table results (label text, got text, want text);

-- Runs `q` as member `uid` (null = anon) and rolls it back.
-- Returns 'ok:<rows>' or 'denied:<sqlstate>'.
create function pg_temp.run(uid text, q text) returns text
language plpgsql as $$
declare n bigint; r text;
begin
  begin
    perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
    perform set_config('request.jwt.claim.role', case when uid is null then 'anon' else 'authenticated' end, true);
    perform set_config('role', case when uid is null then 'anon' else 'authenticated' end, true);
    execute q;
    get diagnostics n = row_count;
    raise exception 'rollback:%', n;
  exception when others then
    if sqlerrm like 'rollback:%' then r := 'ok:' || substr(sqlerrm, 10);
    else r := 'denied:' || sqlstate; end if;
  end;
  return r;
end $$;

-- Runs a single-value select as member `uid`.
create function pg_temp.val(uid text, q text) returns text
language plpgsql as $$
declare v text;
begin
  begin
    perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('role', 'authenticated', true);
    execute q into v;
    raise exception 'rollback:%', coalesce(v, 'null');
  exception when others then
    if sqlerrm like 'rollback:%' then v := substr(sqlerrm, 10);
    else v := 'denied:' || sqlstate; end if;
  end;
  return v;
end $$;

create function pg_temp.check(label text, got text, want text) returns void
language sql as $$ insert into results values (label, got, want) $$;

-- ─── fixtures ───────────────────────────────────────────────────────────
-- A  adult, confirmed at email sign-up (metadata)
-- B  adult, confirmed on the screen
-- L  legacy member, never confirmed, not suspended
-- S  confirmed but suspended
-- D  admin, not confirmed (admins are exempt in the database)
-- N  new account with age_confirmed = false
-- U  confirms during the test
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a', 'a@example.invalid', '{"age_confirmed": true, "locale": "en"}'),
 ('00000000-0000-0000-0000-00000000000b', 'b@example.invalid', '{}'),
 ('00000000-0000-0000-0000-00000000001c', 'l@example.invalid', '{}'),
 ('00000000-0000-0000-0000-00000000005e', 's@example.invalid', '{"age_confirmed": true}'),
 ('00000000-0000-0000-0000-00000000000d', 'd@example.invalid', '{}'),
 ('00000000-0000-0000-0000-00000000000e', 'n@example.invalid', '{"age_confirmed": false}'),
 ('00000000-0000-0000-0000-00000000000f', 'u@example.invalid', '{}');

\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set L '00000000-0000-0000-0000-00000000001c'
\set S '00000000-0000-0000-0000-00000000005e'
\set D '00000000-0000-0000-0000-00000000000d'
\set N '00000000-0000-0000-0000-00000000000e'
\set U '00000000-0000-0000-0000-00000000000f'

-- B confirms the way the screen does.
select pg_temp.check('setup: B confirms on the screen',
  (select case when pg_temp.val(:'B', 'select public.confirm_age()') like 'denied%' then 'fail' else 'ok' end), 'ok');
-- pg_temp.val rolls back, so record B for real as B.
begin;
select set_config('request.jwt.claim.sub', :'B', true);
set local role authenticated;
select public.confirm_age() is not null as b_confirmed;
commit;

set role service_role; select set_config('request.jwt.claim.role', 'service_role', false) as svc;
update public.profiles set name = 'Member ' || right(id::text, 2), topics = '{chumash}';
update public.profiles set suspended = true where id = :'S';
update public.profiles set is_admin = true where id = :'D';
insert into public.profile_contacts (id, whatsapp) values
 (:'A', '+10000000001'), (:'L', '+10000000002'), (:'S', '+10000000003');
-- A and L are connected with a confirmed session; A and S too.
insert into public.connect_requests (id, requester_id, recipient_id, status) values
 ('10000000-0000-0000-0000-0000000000a1', :'A', :'L', 'accepted'),
 ('10000000-0000-0000-0000-0000000000a5', :'A', :'S', 'accepted'),
 ('10000000-0000-0000-0000-0000000000b1', :'B', :'L', 'pending');
insert into public.study_sessions (connect_request_id, proposed_by, status, scheduled_at)
select x.id, :'A', 'confirmed', now() + interval '1 day'
from (values ('10000000-0000-0000-0000-0000000000a1'::uuid), ('10000000-0000-0000-0000-0000000000a5'::uuid)) x(id);
reset role; select set_config('request.jwt.claim.role', '', false) as unsvc;

-- ─── 0049: the record ───────────────────────────────────────────────────
select pg_temp.check('0049 sign-up metadata true records A',
  (select count(*)::text from public.age_confirmations where user_id = :'A'), '1');
select pg_temp.check('0049 metadata false records nothing for N',
  (select count(*)::text from public.age_confirmations where user_id = :'N'), '0');
select pg_temp.check('0049 no metadata records nothing for L',
  (select count(*)::text from public.age_confirmations where user_id = :'L'), '0');
select pg_temp.check('0049 anon cannot call confirm_age',
  pg_temp.run(null, 'select public.confirm_age()'), 'denied:42501');
select pg_temp.check('0049 U can confirm',
  pg_temp.run(:'U', 'select public.confirm_age()'), 'ok:1');
select pg_temp.check('0049 confirming twice keeps the first time',
  pg_temp.val(:'B', $q$ select (public.confirm_age() = (select confirmed_at from public.age_confirmations where user_id = auth.uid()))::text $q$), 'true');
select pg_temp.check('0049 member reads own row',
  pg_temp.val(:'A', 'select count(*) from public.age_confirmations'), '1');
select pg_temp.check('0049 member cannot read others rows',
  pg_temp.val(:'A', format('select count(*) from public.age_confirmations where user_id = %L', :'B')), '0');
select pg_temp.check('0049 admin reads all rows',
  pg_temp.val(:'D', 'select count(*) from public.age_confirmations'), '3');
select pg_temp.check('0049 member cannot insert directly',
  pg_temp.run(:'L', format('insert into public.age_confirmations (user_id) values (%L)', :'L')), 'denied:42501');
select pg_temp.check('0049 member cannot backdate own row',
  pg_temp.run(:'A', $q$ update public.age_confirmations set confirmed_at = '2000-01-01' $q$), 'denied:42501');
select pg_temp.check('0049 member cannot delete own row',
  pg_temp.run(:'A', 'delete from public.age_confirmations'), 'denied:42501');
select pg_temp.check('0049 anon cannot read the table',
  pg_temp.run(null, 'select * from public.age_confirmations'), 'denied:42501');
select pg_temp.check('0049 private helpers are not callable by anon',
  pg_temp.run(null, 'select private.age_confirmed()'), 'denied:42501');

-- U now confirms for real, for the checks below.
begin;
select set_config('request.jwt.claim.sub', :'U', true);
set local role authenticated;
select public.confirm_age() is not null as u_confirmed;
commit;

-- ─── 0050: unconfirmed legacy member L ──────────────────────────────────
select pg_temp.check('L reads own profile',
  pg_temp.val(:'L', format('select count(*) from public.profiles where id = %L', :'L')), '1');
select pg_temp.check('L cannot read other profiles',
  pg_temp.val(:'L', format('select count(*) from public.profiles where id <> %L', :'L')), '0');
select pg_temp.check('L cannot edit own profile',
  pg_temp.run(:'L', $q$ update public.profiles set blurb = 'x' where id = auth.uid() $q$), 'denied:42501');
select pg_temp.check('L cannot send a request',
  pg_temp.run(:'L', format('insert into public.connect_requests (requester_id, recipient_id) values (%L, %L)', :'L', :'B')), 'denied:42501');
select pg_temp.check('L cannot accept a pending request',
  pg_temp.run(:'L', $q$ update public.connect_requests set status = 'accepted' where id = '10000000-0000-0000-0000-0000000000b1' $q$), 'denied:42501');
select pg_temp.check('L can still decline it',
  pg_temp.run(:'L', $q$ update public.connect_requests set status = 'declined' where id = '10000000-0000-0000-0000-0000000000b1' $q$), 'ok:1');
select pg_temp.check('L cannot send a message',
  pg_temp.run(:'L', format($q$ insert into public.messages (connect_request_id, sender_id, body) values ('10000000-0000-0000-0000-0000000000a1', %L, 'hi') $q$, :'L')), 'denied:42501');
select pg_temp.check('L cannot propose a session',
  pg_temp.run(:'L', format($q$ insert into public.study_sessions (connect_request_id, proposed_by, status, scheduled_at) values ('10000000-0000-0000-0000-0000000000a1', %L, 'proposed', now()) $q$, :'L')), 'denied:42501');
select pg_temp.check('L cannot read A contact details',
  pg_temp.val(:'L', format('select count(*) from public.profile_contacts where id = %L', :'A')), '0');
select pg_temp.check('L reads own contact details',
  pg_temp.val(:'L', format('select count(*) from public.profile_contacts where id = %L', :'L')), '1');
select pg_temp.check('L can still report',
  pg_temp.run(:'L', format($q$ insert into public.reports (reporter_id, reported_id, reason) values (%L, %L, 'test') $q$, :'L', :'A')), 'ok:1');
select pg_temp.check('L can still block',
  pg_temp.run(:'L', format('insert into public.blocks (blocker_id, blocked_id) values (%L, %L)', :'L', :'A')), 'ok:1');
select pg_temp.check('L can still cancel a session',
  pg_temp.run(:'L', $q$ update public.study_sessions set status = 'cancelled' where connect_request_id = '10000000-0000-0000-0000-0000000000a1' $q$), 'ok:1');
select pg_temp.check('L cannot delete the profile row directly (0053 removed the self-delete policy; deletion goes through the account-delete API)',
  pg_temp.run(:'L', 'delete from public.profiles where id = auth.uid()'), 'ok:0');

-- ─── 0050: confirmed members toward a legacy member ─────────────────────
select pg_temp.check('A still sees legacy L in Browse',
  pg_temp.val(:'A', format('select count(*) from public.profiles where id = %L', :'L')), '1');
select pg_temp.check('a confirmed member (U) can send a request to legacy L',
  pg_temp.run(:'U', format('insert into public.connect_requests (requester_id, recipient_id) values (%L, %L)', :'U', :'L')), 'ok:1');
select pg_temp.check('A can message legacy L',
  pg_temp.run(:'A', format($q$ insert into public.messages (connect_request_id, sender_id, body) values ('10000000-0000-0000-0000-0000000000a1', %L, 'hi') $q$, :'A')), 'ok:1');
select pg_temp.check('A can read legacy L contact details',
  pg_temp.val(:'A', format('select count(*) from public.profile_contacts where id = %L', :'L')), '1');
select pg_temp.check('A can edit own profile',
  pg_temp.run(:'A', $q$ update public.profiles set blurb = 'x' where id = auth.uid() $q$), 'ok:1');

-- ─── 0050: suspended member S, both directions ──────────────────────────
select pg_temp.check('S cannot send a request',
  pg_temp.run(:'S', format('insert into public.connect_requests (requester_id, recipient_id) values (%L, %L)', :'S', :'B')), 'denied:42501');
select pg_temp.check('nobody can send S a request (generic)',
  pg_temp.run(:'B', format('insert into public.connect_requests (requester_id, recipient_id) values (%L, %L)', :'B', :'S')), 'denied:42501');
select pg_temp.check('S cannot message A',
  pg_temp.run(:'S', format($q$ insert into public.messages (connect_request_id, sender_id, body) values ('10000000-0000-0000-0000-0000000000a5', %L, 'hi') $q$, :'S')), 'denied:42501');
select pg_temp.check('A cannot message S',
  pg_temp.run(:'A', format($q$ insert into public.messages (connect_request_id, sender_id, body) values ('10000000-0000-0000-0000-0000000000a5', %L, 'hi') $q$, :'A')), 'denied:42501');
select pg_temp.check('A cannot propose a session to S',
  pg_temp.run(:'A', format($q$ insert into public.study_sessions (connect_request_id, proposed_by, status, scheduled_at) values ('10000000-0000-0000-0000-0000000000a5', %L, 'proposed', now()) $q$, :'A')), 'denied:42501');
select pg_temp.check('A can cancel the session with S',
  pg_temp.run(:'A', $q$ update public.study_sessions set status = 'cancelled' where connect_request_id = '10000000-0000-0000-0000-0000000000a5' $q$), 'ok:1');
select pg_temp.check('A cannot read S contact details',
  pg_temp.val(:'A', format('select count(*) from public.profile_contacts where id = %L', :'S')), '0');
select pg_temp.check('S cannot read A contact details',
  pg_temp.val(:'S', format('select count(*) from public.profile_contacts where id = %L', :'A')), '0');
select pg_temp.check('S can still report',
  pg_temp.run(:'S', format($q$ insert into public.reports (reporter_id, reported_id, reason) values (%L, %L, 'test') $q$, :'S', :'A')), 'ok:1');

-- ─── admins ─────────────────────────────────────────────────────────────
select pg_temp.check('unconfirmed admin D still reads profiles',
  pg_temp.val(:'D', format('select count(*) from public.profiles where id = %L', :'L')), '1');
select pg_temp.check('unconfirmed admin D still reads contact details',
  pg_temp.val(:'D', format('select count(*) from public.profile_contacts where id = %L', :'S')), '1');

-- ─── unsuspending restores everything ───────────────────────────────────
set role service_role; select set_config('request.jwt.claim.role', 'service_role', false) as svc;
update public.profiles set suspended = false where id = :'S';
reset role; select set_config('request.jwt.claim.role', '', false) as unsvc;
select pg_temp.check('after unsuspend, A can message S',
  pg_temp.run(:'A', format($q$ insert into public.messages (connect_request_id, sender_id, body) values ('10000000-0000-0000-0000-0000000000a5', %L, 'hi') $q$, :'A')), 'ok:1');
select pg_temp.check('after unsuspend, A reads S contact details',
  pg_temp.val(:'A', format('select count(*) from public.profile_contacts where id = %L', :'S')), '1');

-- ─── account deletion removes the record ────────────────────────────────
delete from auth.users where id = :'U';
select pg_temp.check('deleting the account deletes its confirmation',
  (select count(*)::text from public.age_confirmations where user_id = :'U'), '0');

-- ─── report ─────────────────────────────────────────────────────────────
select case when got = want then 'PASS' else 'FAIL' end as result, label, got, want from results;
select count(*) filter (where got = want) as passed, count(*) filter (where got <> want) as failed from results;
do $$ begin
  if exists (select 1 from results where got <> want) then
    raise exception 'age/suspension tests failed';
  end if;
end $$;
