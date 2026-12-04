-- Behaviour test for migration 0048 (block enforcement).
-- THROWAWAY Postgres only (full chain + auth/storage shim), never production.
-- Expected: 'visible=0' where a block hides a profile, 'ok' for allowed
-- inserts, RLS violations for blocked inserts in either direction.
\set ON_ERROR_STOP 0
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','a@x'),('00000000-0000-0000-0000-0000000000b2','b@x'),
 ('00000000-0000-0000-0000-0000000000c3','c@x'),('00000000-0000-0000-0000-0000000000e5','e@x');
set role service_role;
insert into public.profiles(id,name,topics) values
 ('00000000-0000-0000-0000-0000000000a1','Alice','{chumash}'),
 ('00000000-0000-0000-0000-0000000000b2','Bob','{chumash,gemara}'),
 ('00000000-0000-0000-0000-0000000000c3','Carl','{chumash}'),
 ('00000000-0000-0000-0000-0000000000e5','Admin','{}')
on conflict (id) do update set name=excluded.name, topics=excluded.topics;
reset role;
create function pg_temp.as_member(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub',u,true); perform set_config('request.jwt.claim.role','authenticated',true); end $$;
\set A '00000000-0000-0000-0000-0000000000a1'
\set B '00000000-0000-0000-0000-0000000000b2'
\set C '00000000-0000-0000-0000-0000000000c3'
-- Bob blocks Alice.
insert into blocks(blocker_id,blocked_id) values (:'B',:'A');

\echo === 1 blocked member (A) cannot read the blocker (B): expect visible=0
begin; select pg_temp.as_member(:'A'); set local role authenticated;
select 'visible=' || count(*) from profiles where id=:'B'; rollback;
\echo === 2 the blocker (B) can still read the blocked member (A): expect visible=1
begin; select pg_temp.as_member(:'B'); set local role authenticated;
select 'visible=' || count(*) from profiles where id=:'A'; rollback;
\echo === 3 an unrelated member (C) sees both: expect visible=2
begin; select pg_temp.as_member(:'C'); set local role authenticated;
select 'visible=' || count(*) from profiles where id in (:'A',:'B'); rollback;
\echo === 4 blocked member (A) cannot send to blocker (B), no subjects / with subjects: expect RLS errors
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id) values (:'A',:'B'); rollback;
\echo === 4b with subjects (needs migration 0047 applied too; error here otherwise is just the missing column)
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{chumash}'); rollback;
\echo === 5 blocker (B) cannot send to the blocked member (A): expect RLS error
begin; select pg_temp.as_member(:'B'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id) values (:'B',:'A'); rollback;
\echo === 6 legitimate requests still work, either member with an unrelated one: expect ok
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id) values (:'A',:'C') returning 'ok'; rollback;
begin; select pg_temp.as_member(:'C'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id) values (:'C',:'B') returning 'ok'; rollback;
\echo === 7 forging someone elses requester_id is still refused: expect RLS error
begin; select pg_temp.as_member(:'C'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id) values (:'A',:'C'); rollback;
\echo === 8 anon cannot read profiles or call the helpers: expect errors / 0 rows
begin; set local role anon; select count(*) from profiles; rollback;
begin; set local role anon; select private.has_blocked_me(:'B'); rollback;
\echo === 9 the helpers answer only about the caller (C asks about the A/B pair): expect f f
begin; select pg_temp.as_member(:'C'); set local role authenticated;
select private.has_blocked_me(:'B'), private.blocked_either_way(:'B'); rollback;
\echo === 10 unblocking restores both directions: expect visible=1 then ok
delete from blocks;
begin; select pg_temp.as_member(:'A'); set local role authenticated;
select 'visible=' || count(*) from profiles where id=:'B';
insert into connect_requests(requester_id,recipient_id) values (:'A',:'B') returning 'ok'; rollback;
\echo === 11 decline cooldown still enforced: expect RLS error
set role service_role;
insert into connect_requests(requester_id,recipient_id,status) values (:'C',:'B','declined');
reset role;
begin; select pg_temp.as_member(:'C'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id) values (:'C',:'B'); rollback;

\echo === 12 an old pending request cannot be accepted across a block, but can be declined
set role service_role;
delete from connect_requests;
insert into connect_requests(requester_id,recipient_id) values (:'B',:'A'), (:'C',:'A');
reset role;
insert into blocks(blocker_id,blocked_id) values (:'B',:'A');
begin; select pg_temp.as_member(:'A'); set local role authenticated;
update connect_requests set status='accepted' where requester_id=:'B' returning 'ACCEPTED-BAD'; rollback;
begin; select pg_temp.as_member(:'A'); set local role authenticated;
update connect_requests set status='declined' where requester_id=:'B' returning 'declined-ok'; rollback;
\echo === 12b an unrelated pending request is still accepted normally: expect accepted-ok
begin; select pg_temp.as_member(:'A'); set local role authenticated;
update connect_requests set status='accepted' where requester_id=:'C' returning 'accepted-ok'; rollback;
\echo === 13 blockers pending-request photo is not released to the blocked recipient; others still get it
set role service_role;
insert into profile_photos(id,storage_path,status) values (:'B','b/x.jpg','approved'), (:'C','c/x.jpg','approved') on conflict (id) do update set status='approved';
reset role;
begin; select pg_temp.as_member(:'A'); set local role authenticated;
select 'photo_rows=' || count(*) from profile_photos where id in (:'B',:'C'); rollback;
\echo (expect photo_rows=1: Carls, whose request A may still judge; Bob blocked A so Bobs stays hidden)
