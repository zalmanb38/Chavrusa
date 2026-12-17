-- CONNECTION-QA-01: behaviour probe for the connection lifecycle and messaging
-- permissions (migrations 0001-0050 as shipped). THROWAWAY Postgres only (full
-- chain plus the auth/storage shim), never production. Synthetic users only.
-- Every check prints PASS or FAIL; the run raises if anything failed.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table results (label text, got text, want text);

-- Run `q` as member `uid` (null = anon) and roll it back: 'ok:<rows>' / 'denied:<sqlstate>'.
create function pg_temp.run(uid text, q text) returns text language plpgsql as $$
declare n bigint; r text;
begin
  begin
    perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
    perform set_config('request.jwt.claim.role', case when uid is null then 'anon' else 'authenticated' end, true);
    perform set_config('role', case when uid is null then 'anon' else 'authenticated' end, true);
    execute q; get diagnostics n = row_count;
    raise exception 'rollback:%', n;
  exception when others then
    if sqlerrm like 'rollback:%' then r := 'ok:' || substr(sqlerrm, 10); else r := 'denied:' || sqlstate; end if;
  end;
  return r;
end $$;

-- Run `q` as a member and KEEP the effect: same return value.
create function pg_temp.do(uid text, q text) returns text language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claim.sub', uid, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;
  begin
    execute q; get diagnostics n = row_count;
    reset role; return 'ok:' || n;
  exception when others then
    reset role; return 'denied:' || sqlstate;
  end;
end $$;

create function pg_temp.val(uid text, q text) returns text language plpgsql as $$
declare v text;
begin
  begin
    perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
    perform set_config('request.jwt.claim.role', case when uid is null then 'anon' else 'authenticated' end, true);
    perform set_config('role', case when uid is null then 'anon' else 'authenticated' end, true);
    execute q into v;
    raise exception 'rollback:%', coalesce(v, 'null');
  exception when others then
    if sqlerrm like 'rollback:%' then v := substr(sqlerrm, 10); else v := 'denied:' || sqlstate; end if;
  end;
  return v;
end $$;

create function pg_temp.check(label text, got text, want text) returns void language sql as $$
  insert into results values (label, got, want) $$;

-- A, B, C, D are ordinary adults; X is an outsider; ADM is an admin.
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000000' || n)::uuid, n || '@example.invalid', '{"age_confirmed": true}'
from unnest(array['a1','b2','c3','d4','e5','f6']) n;
\set A '00000000-0000-0000-0000-0000000000a1'
\set B '00000000-0000-0000-0000-0000000000b2'
\set C '00000000-0000-0000-0000-0000000000c3'
\set D '00000000-0000-0000-0000-0000000000d4'
\set X '00000000-0000-0000-0000-0000000000e5'
\set ADM '00000000-0000-0000-0000-0000000000f6'
set role service_role; select set_config('request.jwt.claim.role', 'service_role', false) as svc;
update public.profiles set name = 'Member ' || right(id::text, 2), topics = '{chumash,gemara}';
update public.profiles set is_admin = true where id = :'ADM';
reset role; select set_config('request.jwt.claim.role', '', false) as unsvc;

-- ─── sending, duplicates, self and reverse requests ─────────────────────
select pg_temp.check('A can send B a request',
  pg_temp.do(:'A', format($q$insert into public.connect_requests(requester_id,recipient_id) values (%L,%L)$q$, :'A', :'B')), 'ok:1');
select pg_temp.check('duplicate A to B while pending is refused (unique)',
  pg_temp.run(:'A', format($q$insert into public.connect_requests(requester_id,recipient_id) values (%L,%L)$q$, :'A', :'B')), 'denied:23505');
select pg_temp.check('cannot request as someone else',
  pg_temp.run(:'C', format($q$insert into public.connect_requests(requester_id,recipient_id) values (%L,%L)$q$, :'A', :'B')), 'denied:42501');
select pg_temp.check('cannot request yourself',
  pg_temp.run(:'C', format($q$insert into public.connect_requests(requester_id,recipient_id) values (%L,%L)$q$, :'C', :'C')), 'denied:23514');
-- Reverse request while A to B is pending: two live rows for one pair?
-- Today the database allows it (two live rows for one pair); the client now checks first.
-- Run with -v after_0054=1 once the PROPOSED one-live-request-per-pair index is applied to expect a refusal.
\if :{?after_0054}
\set reverse_want denied:23505
\else
\set reverse_want ok:1
\endif
select pg_temp.check('reverse request B to A while A to B pending (refused only after the proposed index)',
  pg_temp.run(:'B', format($q$insert into public.connect_requests(requester_id,recipient_id) values (%L,%L)$q$, :'B', :'A')), :'reverse_want');

-- ─── responding: who, when, stale ───────────────────────────────────────
select pg_temp.check('requester cannot accept their own request',
  pg_temp.run(:'A', format($q$update public.connect_requests set status='accepted' where requester_id=%L and recipient_id=%L$q$, :'A', :'B')), 'ok:0');
select pg_temp.check('outsider cannot accept',
  pg_temp.run(:'C', format($q$update public.connect_requests set status='accepted' where requester_id=%L and recipient_id=%L$q$, :'A', :'B')), 'ok:0');
select pg_temp.check('recipient accepts',
  pg_temp.do(:'B', format($q$update public.connect_requests set status='accepted' where requester_id=%L and recipient_id=%L and status='pending'$q$, :'A', :'B')), 'ok:1');
select pg_temp.check('stale second accept updates zero rows (no error)',
  pg_temp.run(:'B', format($q$update public.connect_requests set status='accepted' where requester_id=%L and recipient_id=%L$q$, :'A', :'B')), 'ok:0');
select pg_temp.check('accepted match cannot be declined afterwards',
  pg_temp.run(:'B', format($q$update public.connect_requests set status='declined' where requester_id=%L and recipient_id=%L$q$, :'A', :'B')), 'ok:0');
select pg_temp.check('requester cannot rewrite accepted row to another recipient',
  pg_temp.run(:'A', format($q$update public.connect_requests set recipient_id=%L where requester_id=%L$q$, :'C', :'A')), 'ok:0');

-- ─── messaging before and after acceptance ──────────────────────────────
set role service_role; select set_config('request.jwt.claim.role', 'service_role', false) as svc;
insert into public.connect_requests(id, requester_id, recipient_id) values ('20000000-0000-0000-0000-000000000001', :'C', :'D');
reset role; select set_config('request.jwt.claim.role', '', false) as unsvc;
select pg_temp.check('no messages while the request is pending (sender)',
  pg_temp.run(:'C', format($q$insert into public.messages(connect_request_id,sender_id,body) values ('20000000-0000-0000-0000-000000000001',%L,'hi')$q$, :'C')), 'denied:42501');
select pg_temp.check('no messages while the request is pending (recipient)',
  pg_temp.run(:'D', format($q$insert into public.messages(connect_request_id,sender_id,body) values ('20000000-0000-0000-0000-000000000001',%L,'hi')$q$, :'D')), 'denied:42501');

select id as ab from public.connect_requests where requester_id = :'A' and recipient_id = :'B' \gset
select pg_temp.check('A messages B after acceptance',
  pg_temp.do(:'A', format($q$insert into public.messages(connect_request_id,sender_id,body) select id,%L,'shalom' from public.connect_requests where requester_id=%L and recipient_id=%L$q$, :'A', :'A', :'B')), 'ok:1');
-- Client-chosen message ids (idempotent retries): the id is the message's own.
select pg_temp.check('A sends with its own message id',
  pg_temp.do(:'A', format($q$insert into public.messages(id,connect_request_id,sender_id,body) values ('30000000-0000-4000-8000-000000000001',%L,%L,'with id')$q$, :'ab', :'A')), 'ok:1');
select pg_temp.check('a retry with the same id is a unique violation, not a second message',
  pg_temp.run(:'A', format($q$insert into public.messages(id,connect_request_id,sender_id,body) values ('30000000-0000-4000-8000-000000000001',%L,%L,'with id')$q$, :'ab', :'A')), 'denied:23505');
select pg_temp.check('the sender can find the stored message by id (what the route answers with)',
  pg_temp.val(:'A', format($q$select count(*) from public.messages where id='30000000-0000-4000-8000-000000000001' and connect_request_id=%L and sender_id=%L$q$, :'ab', :'A')), '1');
select pg_temp.check('B reusing A''s id is refused and cannot read it back as their own send',
  pg_temp.run(:'B', format($q$insert into public.messages(id,connect_request_id,sender_id,body) values ('30000000-0000-4000-8000-000000000001',%L,%L,'steal')$q$, :'ab', :'B')), 'denied:23505');
select pg_temp.check('B cannot find A''s message as its own send',
  pg_temp.val(:'B', format($q$select count(*) from public.messages where id='30000000-0000-4000-8000-000000000001' and sender_id=%L$q$, :'B')), '0');
select pg_temp.check('an outsider cannot see it by id',
  pg_temp.val(:'C', $q$select count(*) from public.messages where id='30000000-0000-4000-8000-000000000001'$q$), '0');
select pg_temp.check('exactly one message exists for that id', (select count(*)::text from public.messages where id='30000000-0000-4000-8000-000000000001'), '1');
select pg_temp.check('A cannot post as B',
  pg_temp.run(:'A', format($q$insert into public.messages(connect_request_id,sender_id,body) select id,%L,'forged' from public.connect_requests where requester_id=%L and recipient_id=%L$q$, :'B', :'A', :'B')), 'denied:42501');
select pg_temp.check('empty message refused', pg_temp.run(:'A', format($q$insert into public.messages(connect_request_id,sender_id,body) select id,%L,'   ' from public.connect_requests where requester_id=%L and recipient_id=%L$q$, :'A', :'A', :'B')), 'denied:23514');
select pg_temp.check('2001-character message refused', pg_temp.run(:'A', format($q$insert into public.messages(connect_request_id,sender_id,body) select id,%L,repeat('x',2001) from public.connect_requests where requester_id=%L and recipient_id=%L$q$, :'A', :'A', :'B')), 'denied:23514');

-- ─── unauthorised access to a private conversation ──────────────────────
select pg_temp.check('outsider C cannot read A-B thread', pg_temp.val(:'C', 'select count(*) from public.messages'), '0');
select pg_temp.check('outsider C cannot post into A-B thread',
  pg_temp.run(:'C', format($q$insert into public.messages(connect_request_id,sender_id,body) values (%L,%L,'intruder')$q$, :'ab', :'C')), 'denied:42501');
select pg_temp.check('outsider C cannot mark A-B messages read', pg_temp.run(:'C', $q$update public.messages set read_at=now()$q$), 'ok:0');
select pg_temp.check('outsider C cannot delete A-B messages', pg_temp.run(:'C', $q$delete from public.messages$q$), 'ok:0');
select pg_temp.check('participant cannot delete messages', pg_temp.run(:'A', $q$delete from public.messages$q$), 'ok:0');
select pg_temp.check('admin cannot read private threads without a report', pg_temp.val(:'ADM', 'select count(*) from public.messages'), '0');
select pg_temp.check('anon reads nothing from messages', pg_temp.run(null, 'select * from public.messages'), 'ok:0');
select pg_temp.check('anon reads nothing from connect_requests', pg_temp.run(null, 'select * from public.connect_requests'), 'ok:0');
select pg_temp.check('outsider C sees neither request row', pg_temp.val(:'C', format('select count(*) from public.connect_requests where %L in (requester_id, recipient_id)', :'A')), '0');

-- ─── read receipts and unread counts ────────────────────────────────────
select pg_temp.check('sender cannot mark their own message read', pg_temp.run(:'A', $q$update public.messages set read_at=now() where sender_id = auth.uid()$q$), 'ok:0');
select pg_temp.check('B sees 2 unread; A sees 0',
  pg_temp.val(:'B', format($q$select count(*) from public.messages where sender_id <> %L and read_at is null$q$, :'B'))
  || '/' || pg_temp.val(:'A', format($q$select count(*) from public.messages where sender_id <> %L and read_at is null$q$, :'A')), '2/0');
select pg_temp.check('recipient cannot rewrite the body while marking read',
  pg_temp.val(:'B', $q$with u as (update public.messages set body='tampered', read_at=now() returning body) select body from u$q$), 'shalom');
select pg_temp.check('B marks read', pg_temp.do(:'B', $q$update public.messages set read_at=now() where read_at is null and sender_id <> auth.uid()$q$), 'ok:2');
select pg_temp.check('marking read twice is a no-op', pg_temp.do(:'B', $q$update public.messages set read_at=now() where read_at is null and sender_id <> auth.uid()$q$), 'ok:0');

-- ─── decline and the 7-day cooldown ─────────────────────────────────────
select pg_temp.check('D declines C', pg_temp.do(:'D', format($q$update public.connect_requests set status='declined' where requester_id=%L and recipient_id=%L$q$, :'C', :'D')), 'ok:1');
select pg_temp.check('C cannot ask D again at once (cooldown)',
  pg_temp.run(:'C', format($q$insert into public.connect_requests(requester_id,recipient_id) values (%L,%L)$q$, :'C', :'D')), 'denied:42501');
select pg_temp.check('D may ask C straight away (declining party is free)',
  pg_temp.run(:'D', format($q$insert into public.connect_requests(requester_id,recipient_id) values (%L,%L)$q$, :'D', :'C')), 'ok:1');
select pg_temp.check('declined requester cannot post', pg_temp.run(:'C', format($q$insert into public.messages(connect_request_id,sender_id,body) values ('20000000-0000-0000-0000-000000000001',%L,'x')$q$, :'C')), 'denied:42501');
alter table public.connect_requests disable trigger connect_requests_set_updated_at;
update public.connect_requests set updated_at = now() - interval '8 days' where id = '20000000-0000-0000-0000-000000000001';
alter table public.connect_requests enable trigger connect_requests_set_updated_at;
select pg_temp.check('C may ask D again after 7 days',
  pg_temp.run(:'C', format($q$insert into public.connect_requests(requester_id,recipient_id) values (%L,%L)$q$, :'C', :'D')), 'ok:1');

-- ─── subject-specific requests ──────────────────────────────────────────
select pg_temp.check('subject outside recipient profile refused',
  pg_temp.run(:'X', format($q$insert into public.connect_requests(requester_id,recipient_id,topics) values (%L,%L,'{tanya}')$q$, :'X', :'C')), 'denied:22023');
select pg_temp.check('duplicate subject refused',
  pg_temp.run(:'X', format($q$insert into public.connect_requests(requester_id,recipient_id,topics) values (%L,%L,'{chumash,chumash}')$q$, :'X', :'C')), 'denied:22023');
select pg_temp.check('valid subject accepted',
  pg_temp.run(:'X', format($q$insert into public.connect_requests(requester_id,recipient_id,topics) values (%L,%L,'{gemara}')$q$, :'X', :'C')), 'ok:1');

-- ─── blocking ends the match and cuts both directions ───────────────────
select pg_temp.check('B blocks A', pg_temp.do(:'B', format($q$insert into public.blocks(blocker_id,blocked_id) values (%L,%L)$q$, :'B', :'A')), 'ok:1');
select pg_temp.check('blocking again is refused (unique), not silently doubled', pg_temp.run(:'B', format($q$insert into public.blocks(blocker_id,blocked_id) values (%L,%L)$q$, :'B', :'A')), 'denied:23505');
select pg_temp.check('block deleted the match and its messages',
  (select count(*)::text from public.connect_requests where requester_id=:'A' and recipient_id=:'B')
  || '/' || (select count(*)::text from public.messages), '0/0');
select pg_temp.check('match ending was recorded', (select count(*)::text from public.match_endings where ended_by=:'B'), '1');
select pg_temp.check('A (blocked) cannot request B',
  pg_temp.run(:'A', format($q$insert into public.connect_requests(requester_id,recipient_id) values (%L,%L)$q$, :'A', :'B')), 'denied:42501');
select pg_temp.check('B (blocker) cannot request A',
  pg_temp.run(:'B', format($q$insert into public.connect_requests(requester_id,recipient_id) values (%L,%L)$q$, :'B', :'A')), 'denied:42501');
select pg_temp.check('A (blocked) cannot read B profile', pg_temp.val(:'A', format('select count(*) from public.profiles where id=%L', :'B')), '0');
select pg_temp.check('B can still read A (Blocked list)', pg_temp.val(:'B', format('select count(*) from public.profiles where id=%L', :'A')), '1');
-- Pending request that predates a block cannot be accepted across it.
set role service_role; select set_config('request.jwt.claim.role', 'service_role', false) as svc;
insert into public.connect_requests(id, requester_id, recipient_id) values ('20000000-0000-0000-0000-000000000009', :'X', :'D');
insert into public.blocks(blocker_id, blocked_id) values (:'D', :'X');
reset role; select set_config('request.jwt.claim.role', '', false) as unsvc;
select pg_temp.check('accepting across a block is refused', pg_temp.run(:'D', $q$update public.connect_requests set status='accepted' where id='20000000-0000-0000-0000-000000000009'$q$), 'denied:42501');
select pg_temp.check('declining across a block still works', pg_temp.run(:'D', $q$update public.connect_requests set status='declined' where id='20000000-0000-0000-0000-000000000009'$q$), 'ok:1');

-- ─── unmatch on the database side ───────────────────────────────────────
set role service_role; select set_config('request.jwt.claim.role', 'service_role', false) as svc;
insert into public.connect_requests(id, requester_id, recipient_id, status) values ('20000000-0000-0000-0000-000000000011', :'C', :'X', 'accepted');
insert into public.messages(connect_request_id, sender_id, body) values ('20000000-0000-0000-0000-000000000011', :'C', 'hello');
reset role; select set_config('request.jwt.claim.role', '', false) as unsvc;
select pg_temp.check('participant ends match',
  pg_temp.do(:'X', $q$delete from public.connect_requests where id='20000000-0000-0000-0000-000000000011'$q$), 'ok:1');
select pg_temp.check('ending a match cascades its messages',
  (select count(*)::text from public.messages where connect_request_id='20000000-0000-0000-0000-000000000011'), '0');
select pg_temp.check('after unmatch the ex-partner cannot post',
  pg_temp.run(:'C', format($q$insert into public.messages(connect_request_id,sender_id,body) values ('20000000-0000-0000-0000-000000000011',%L,'x')$q$, :'C')), 'denied:42501');

-- ─── status transitions into a second live row (proposed index only) ────
\if :{?after_0054}
set role service_role; select set_config('request.jwt.claim.role', 'service_role', false) as svc;
insert into public.connect_requests(id, requester_id, recipient_id, status) values
  ('20000000-0000-0000-0000-0000000000a1', :'D', :'ADM', 'declined'),
  ('20000000-0000-0000-0000-0000000000a2', :'ADM', :'D', 'pending');
reset role; select set_config('request.jwt.claim.role', '', false) as unsvc;
select pg_temp.check('declined row cannot be revived beside a live opposite request',
  pg_temp.run(:'ADM', $q$update public.connect_requests set status='pending' where id='20000000-0000-0000-0000-0000000000a1'$q$), 'denied:23505');
\endif

-- ─── report ─────────────────────────────────────────────────────────────
select case when got = want then 'PASS' else 'FAIL' end as result, label, got, want from results;
select count(*) filter (where got = want) as passed, count(*) filter (where got <> want) as failed from results;
do $$ begin
  if exists (select 1 from results where got <> want) then raise exception 'connection QA probe failed'; end if;
end $$;
