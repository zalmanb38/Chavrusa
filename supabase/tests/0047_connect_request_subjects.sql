-- Behaviour test for migration 0047 (connect request subjects).
-- Run against a THROWAWAY Postgres with the full migration chain applied
-- and a minimal auth/storage shim (anon/authenticated/service_role roles,
-- auth.uid() reading request.jwt.claim.sub, storage.buckets/objects, grants
-- on auth to those roles). NEVER against production.
-- Expected OK: 1, 2, 8 (no subjects), 11, 12 (accept). Everything else
-- errors with invalid_connect_subjects, 'subjects cannot be changed', or
-- an RLS violation. Case 11 documents a pre-existing blocking gap.
\set ON_ERROR_STOP 0
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','a@x'),('00000000-0000-0000-0000-0000000000b2','b@x'),
 ('00000000-0000-0000-0000-0000000000c3','c@x'),('00000000-0000-0000-0000-0000000000d4','d@x');
set role service_role;
insert into public.profiles(id,name,topics) values
 ('00000000-0000-0000-0000-0000000000a1','Alice','{chumash,gemara}'),
 ('00000000-0000-0000-0000-0000000000b2','Bob','{chumash,mishnah,other}'),
 ('00000000-0000-0000-0000-0000000000c3','Carl','{}'),
 ('00000000-0000-0000-0000-0000000000d4','Dan','{gemara}')
on conflict (id) do update set name=excluded.name, topics=excluded.topics;
update public.profiles set suspended=true where name='Dan';
reset role;
create function pg_temp.as_member(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub',u,true); perform set_config('request.jwt.claim.role','authenticated',true); end $$;
\set A '00000000-0000-0000-0000-0000000000a1'
\set B '00000000-0000-0000-0000-0000000000b2'
\set C '00000000-0000-0000-0000-0000000000c3'
\set D '00000000-0000-0000-0000-0000000000d4'
\echo === 1 legacy insert without topics (A->B): expect OK
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id) values (:'A',:'B') returning topics; rollback;
\echo === 2 valid subjects (A->B chumash): expect OK
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{chumash}') returning topics; rollback;
\echo === 3 stale/unlisted key gemara (B does not list): expect invalid_connect_subjects
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{gemara}'); rollback;
\echo === 4 duplicates: expect error
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{chumash,chumash}'); rollback;
\echo === 5 other key: expect error
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{other}'); rollback;
\echo === 6 null element / bad format / uppercase-digit: expect errors
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B',array[null]::text[]); rollback;
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{chumash;drop}'); rollback;
\echo === 7 more than 8: expect error
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{aa,bb,cc,dd,ee,ff,gg,hh,ii}'); rollback;
\echo === 8 recipient with no topics (C) and subject: expect error; no subject OK
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'C','{chumash}'); rollback;
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id) values (:'A',:'C') returning topics; rollback;
\echo === 9 suspended recipient (D) with listed subject: expect same generic error
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'D','{gemara}'); rollback;
\echo === 10 recipient blocked requester: expect same generic error; block oracle via forged requester_id also generic
insert into blocks(blocker_id,blocked_id) values (:'B',:'A');
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{chumash}'); rollback;
begin; select pg_temp.as_member(:'C'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{chumash}'); rollback;
\echo === 11 blocked, NO subjects: PRE-EXISTING gap, not changed by 0047 - the insert still succeeds (blocks policy hides the block from the blocked requester)
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id) values (:'A',:'B'); rollback;
delete from blocks;
\echo === 12 recipient cannot change topics; can still accept
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{chumash}');
begin; select pg_temp.as_member(:'B'); set local role authenticated;
update connect_requests set topics='{gemara}' where recipient_id=:'B'; rollback;
begin; select pg_temp.as_member(:'B'); set local role authenticated;
update connect_requests set status='accepted' where recipient_id=:'B' returning status, topics; commit;
\echo === 13 requester cannot edit topics either
begin; select pg_temp.as_member(:'A'); set local role authenticated;
update connect_requests set topics='{chumash,mishnah}' where requester_id=:'A'; rollback;
\echo === 13b anon (public key) probing with a forged requester: expect invalid_connect_subjects whatever the truth
insert into blocks(blocker_id,blocked_id) values (:'B',:'A');
begin; set local role anon;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{chumash}'); rollback;
begin; set local role anon;
insert into connect_requests(requester_id,recipient_id,topics) values (:'C',:'B','{chumash}'); rollback;
begin; set local role anon;
insert into connect_requests(requester_id,recipient_id,topics) values (:'C',:'B','{gemara}'); rollback;
delete from blocks;
\echo === 13c 2-D / offset arrays, commas, empty strings: expect errors
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'C','{{chumash,gemara}}'); rollback;
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B',array['chumash,mishnah']); rollback;
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B',array['']); rollback;
\echo === 14 service role writing junk directly: column CHECK is the backstop (expect errors)
set role service_role;
insert into connect_requests(requester_id,recipient_id,topics) values (:'C',:'A', array_fill('xx'::text,array[9]));
insert into connect_requests(requester_id,recipient_id,topics) values (:'C',:'A', array['<script>']);
reset role;
\echo === 15 existing declined/cooldown rows unaffected
select count(*) from connect_requests where topics = '{}';
\echo === 16 a made-up key planted on the recipients own profile is still refused
set role service_role;
update public.profiles set topics = '{chumash,fakekey}' where name = 'Bob';
reset role;
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{fakekey}'); rollback;
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into connect_requests(requester_id,recipient_id,topics) values (:'A',:'B','{chumash,fakekey}'); rollback;
\echo === 17 allowed table cannot be written by members
begin; select pg_temp.as_member(:'A'); set local role authenticated;
insert into public.request_subject_keys values ('fakekey'); rollback;
