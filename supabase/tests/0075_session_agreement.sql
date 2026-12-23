-- Behaviour test for migration 0075 (a confirmed session changes only by agreement).
-- THROWAWAY Postgres only (full chain plus the auth/storage shim), never
-- production. Synthetic users only. Run it with scripts/test-session-agreement-db.mjs.
--
-- Every write is made as a signed-in member through the same role and row
-- rules the API uses, so a PASS means a direct API call is refused too.
-- Each scenario is rolled back, so the fixtures stay the same for every check.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create temp table results (label text, got text, want text);

-- Runs `steps` in order, each as its own member ('A: update ...'), then reads
-- `probe` as the table owner, and rolls everything back. A refused step ends
-- the scenario: 'refused@<step>:<sqlstate>'. An update that matches no row
-- (row rules hid it) counts as refused too: 'norow@<step>'.
create function pg_temp.play(steps text[], probe text default null) returns text
language plpgsql as $$
declare
  s text; i int := 0; n bigint; r text; who text;
begin
  begin
    foreach s in array steps loop
      i := i + 1;
      who := split_part(s, ': ', 1);
      perform set_config('request.jwt.claim.sub', case who
        when 'A' then '00000000-0000-0000-0000-00000000000a'
        when 'B' then '00000000-0000-0000-0000-00000000000b'
        when 'C' then '00000000-0000-0000-0000-00000000000c'
        when 'D' then '00000000-0000-0000-0000-00000000000d'
        else '' end, true);
      perform set_config('request.jwt.claim.role', case who when 'anon' then 'anon' when 'service' then 'service_role' else 'authenticated' end, true);
      perform set_config('role', case who when 'owner' then 'postgres' when 'anon' then 'anon' when 'service' then 'service_role' else 'authenticated' end, true);
      begin
        execute substr(s, length(who) + 3);
        get diagnostics n = row_count;
      exception when others then
        raise exception 'done:refused@%:%', i, sqlstate;
      end;
      if n = 0 then raise exception 'done:norow@%', i; end if;
    end loop;
    perform set_config('role', 'postgres', true);
    perform set_config('request.jwt.claim.sub', '', true);
    if probe is null then r := 'ok'; else execute probe into r; end if;
    raise exception 'done:%', coalesce(r, 'null');
  exception when others then
    if sqlerrm like 'done:%' then r := substr(sqlerrm, 6); else r := 'ERROR ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  return r;
end $$;

create function pg_temp.t(label text, got text, want text) returns void
language sql as $$ insert into results values (label, got, want) $$;

-- ─── fixtures ───────────────────────────────────────────────────────────
-- A and B are chavrusas. C is a stranger to them, matched with A.
-- D is an admin who belongs to no connection.
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a', 'a@example.invalid', '{"age_confirmed": true}'),
 ('00000000-0000-0000-0000-00000000000b', 'b@example.invalid', '{"age_confirmed": true}'),
 ('00000000-0000-0000-0000-00000000000c', 'c@example.invalid', '{"age_confirmed": true}'),
 ('00000000-0000-0000-0000-00000000000d', 'd@example.invalid', '{"age_confirmed": true}');
set role service_role; select set_config('request.jwt.claim.role', 'service_role', false) as svc;
update public.profiles set name = 'Member ' || right(id::text, 1), topics = '{chumash}';
update public.profiles set is_admin = true where id::text like '%d';
insert into public.profile_contacts (id, whatsapp) values
 ('00000000-0000-0000-0000-00000000000a', '+10000000001'), ('00000000-0000-0000-0000-00000000000b', '+10000000002');
insert into public.connect_requests (id, requester_id, recipient_id, status) values
 ('10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'accepted'),
 ('10000000-0000-0000-0000-0000000000ac', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', 'accepted');
-- s1 confirmed (B proposed, A agreed); s2 proposed by B; s3 a time B withdrew;
-- s4 confirmed and already past; s5 confirmed in the other connection.
insert into public.study_sessions (id, connect_request_id, proposed_by, status, scheduled_at, note) values
 ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000b', 'confirmed', '2090-01-03 20:00+00', 'Perek 3'),
 ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000b', 'proposed',  '2090-01-05 20:00+00', ''),
 ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000b', 'cancelled', '2090-01-06 20:00+00', ''),
 ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000b', 'confirmed', '2020-01-01 20:00+00', ''),
 ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-0000000000ac', '00000000-0000-0000-0000-00000000000a', 'confirmed', '2090-01-04 20:00+00', '');
reset role; select set_config('request.jwt.claim.role', '', false) as unsvc;

\set S1 '''20000000-0000-0000-0000-000000000001'''
\set A  '''00000000-0000-0000-0000-00000000000a'''
\set B  '''00000000-0000-0000-0000-00000000000b'''

-- Plays `steps`, then counts whether A can read B's private contact details.
create function pg_temp.sees(steps text[]) returns text language plpgsql as $$
declare r text;
begin
  begin
    perform pg_temp.apply(steps);
    perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
    perform set_config('role', 'authenticated', true);
    select count(*)::text into r from public.profile_contacts where id::text like '%0b';
    raise exception 'done:%', r;
  exception when others then r := sqlerrm; end;
  return r;
end $$;
create function pg_temp.apply(steps text[]) returns void language plpgsql as $$
declare s text;
begin
  foreach s in array steps loop
    perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000' || lower(left(s, 1)), true);
    perform set_config('role', 'authenticated', true);
    execute substr(s, 4);
  end loop;
end $$;

-- ─── attacks: every one must be refused ─────────────────────────────────
select pg_temp.t('ATTACK move a confirmed session (not the proposer)', pg_temp.play(array[
  $q$A: update public.study_sessions set scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK move a confirmed session (the proposer)', pg_temp.play(array[
  $q$B: update public.study_sessions set scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK move while restating status = confirmed', pg_temp.play(array[
  $q$A: update public.study_sessions set scheduled_at = '2090-02-01 20:00+00', status = 'confirmed' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK reopen under the OTHER name with a new time, then confirm it', pg_temp.play(array[
  $q$A: update public.study_sessions set status = 'proposed', scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000001'$q$,
  $q$A: update public.study_sessions set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK rewrite the other side''s open proposal, then confirm it', pg_temp.play(array[
  $q$A: update public.study_sessions set scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000002'$q$,
  $q$A: update public.study_sessions set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000002'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK revive a time the other side withdrew, then confirm it', pg_temp.play(array[
  $q$A: update public.study_sessions set status = 'proposed' where id = '20000000-0000-0000-0000-000000000003'$q$,
  $q$A: update public.study_sessions set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000003'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK cancel a confirmed session, reopen it at another time in the other name, then confirm it', pg_temp.play(array[
  $q$A: update public.study_sessions set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000001'$q$,
  $q$A: update public.study_sessions set status = 'proposed', scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000001'$q$,
  $q$A: update public.study_sessions set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'refused@2:42501');
-- With no confirmed session left, A cannot read B's details; reviving what B withdrew must not change that.
select pg_temp.t('ATTACK read contact details by reviving a withdrawn time', pg_temp.sees(array[
  $q$A: update public.study_sessions set status = 'cancelled' where status = 'confirmed' and connect_request_id::text like '%ab'$q$,
  $q$A: update public.study_sessions set status = 'proposed' where id = '20000000-0000-0000-0000-000000000003'$q$,
  $q$A: update public.study_sessions set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000003'$q$]), 'A cancelled session is final; suggest a new time');
select pg_temp.t('ATTACK overwrite a confirmed session with my own proposal', pg_temp.play(array[
  $q$A: update public.study_sessions set status = 'proposed', scheduled_at = '2090-02-01 20:00+00', proposed_by = '00000000-0000-0000-0000-00000000000a' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK proposer reopens a confirmed session', pg_temp.play(array[
  $q$B: update public.study_sessions set status = 'proposed' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK change the note on a confirmed session', pg_temp.play(array[
  $q$A: update public.study_sessions set note = 'moved to Wednesday' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK put words in the other side''s open proposal', pg_temp.play(array[
  $q$A: update public.study_sessions set note = 'I will pay' where id = '20000000-0000-0000-0000-000000000002'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK change the note while confirming', pg_temp.play(array[
  $q$A: update public.study_sessions set status = 'confirmed', note = 'x' where id = '20000000-0000-0000-0000-000000000002'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK rewrite a past session''s time', pg_temp.play(array[
  $q$A: update public.study_sessions set scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000004'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK rewrite the time while cancelling', pg_temp.play(array[
  $q$A: update public.study_sessions set status = 'cancelled', scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK re-date the row', pg_temp.play(array[
  $q$A: update public.study_sessions set created_at = now() + interval '9 days' where id = '20000000-0000-0000-0000-000000000002'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK upsert over a confirmed session', pg_temp.play(array[
  $q$A: insert into public.study_sessions (id, connect_request_id, proposed_by, scheduled_at) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000a', '2090-02-01 20:00+00') on conflict (id) do update set scheduled_at = excluded.scheduled_at$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK delete a session', pg_temp.play(array[
  $q$A: delete from public.study_sessions where id = '20000000-0000-0000-0000-000000000001'$q$]), 'norow@1');
select pg_temp.t('ATTACK stranger moves a session', pg_temp.play(array[
  $q$C: update public.study_sessions set scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'norow@1');
select pg_temp.t('ATTACK stranger cancels a session', pg_temp.play(array[
  $q$C: update public.study_sessions set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'norow@1');
select pg_temp.t('ATTACK admin outside the connection moves a session', pg_temp.play(array[
  $q$D: update public.study_sessions set scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'norow@1');
select pg_temp.t('ATTACK signed-out caller moves a session', pg_temp.play(array[
  $q$anon: update public.study_sessions set scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'norow@1');
select pg_temp.t('ATTACK confirm your own proposal', pg_temp.play(array[
  $q$B: update public.study_sessions set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000002'$q$]), 'refused@1:42501');
select pg_temp.t('ATTACK insert an already confirmed session', pg_temp.play(array[
  $q$A: insert into public.study_sessions (connect_request_id, proposed_by, scheduled_at, status) values ('10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000a', '2090-02-01 20:00+00', 'confirmed')$q$]), 'refused@1:42501');

-- ─── regressions: everything the site does today still works ────────────
select pg_temp.t('KEEP confirm the other side''s proposal', pg_temp.play(array[
  $q$A: update public.study_sessions set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000002'$q$],
  $q$select status from public.study_sessions where id = '20000000-0000-0000-0000-000000000002'$q$), 'confirmed');
select pg_temp.t('KEEP counter the other side''s proposal, who then confirms', pg_temp.play(array[
  $q$A: update public.study_sessions set scheduled_at = '2090-02-01 20:00+00', proposed_by = '00000000-0000-0000-0000-00000000000a', status = 'proposed' where id = '20000000-0000-0000-0000-000000000002'$q$,
  $q$B: update public.study_sessions set status = 'confirmed' where id = '20000000-0000-0000-0000-000000000002'$q$],
  $q$select status || ' ' || (scheduled_at at time zone 'utc')::date from public.study_sessions where id = '20000000-0000-0000-0000-000000000002'$q$), 'confirmed 2090-02-01');
select pg_temp.t('KEEP edit your own open proposal', pg_temp.play(array[
  $q$B: update public.study_sessions set scheduled_at = '2090-02-02 20:00+00', note = 'later' where id = '20000000-0000-0000-0000-000000000002'$q$]), 'ok');
select pg_temp.t('KEEP turn down a proposal', pg_temp.play(array[
  $q$A: update public.study_sessions set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000002'$q$]), 'ok');
select pg_temp.t('KEEP withdraw your own proposal', pg_temp.play(array[
  $q$B: update public.study_sessions set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000002'$q$]), 'ok');
select pg_temp.t('KEEP cancel a confirmed session (proposer)', pg_temp.play(array[
  $q$B: update public.study_sessions set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'ok');
select pg_temp.t('KEEP cancel a confirmed session (other side); time and note stay on record', pg_temp.play(array[
  $q$A: update public.study_sessions set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000001'$q$],
  $q$select status || ' ' || (scheduled_at at time zone 'utc')::date || ' ' || note from public.study_sessions where id = '20000000-0000-0000-0000-000000000001'$q$), 'cancelled 2090-01-03 Perek 3');
select pg_temp.t('KEEP suggest an additional session', pg_temp.play(array[
  $q$A: insert into public.study_sessions (connect_request_id, proposed_by, scheduled_at) values ('10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000a', '2090-02-01 20:00+00')$q$]), 'ok');
select pg_temp.t('SUPERSEDED by 0079: the other member''s one-week move is no longer applied directly (agreement flow is tested in 0079_weekly_seder_agreement.sql)', pg_temp.play(array[
  $q$A: select public.recurring_seder_save('10000000-0000-0000-0000-0000000000ab', 'UTC', extract(dow from current_date + 7)::int, '20:00', 60, current_date)$q$,
  $q$B: select public.recurring_seder_exception(id, current_date + 7, 'move', (current_date + 8) + interval '20 hours') from public.recurring_sedarim$q$,
  $q$A: select public.recurring_seder_exception(id, current_date + 14, 'skip') from public.recurring_sedarim$q$,
  $q$B: select public.recurring_seder_pause(id, current_date + 30) from public.recurring_sedarim$q$,
  $q$A: select public.recurring_seder_end(id) from public.recurring_sedarim$q$],
  $q$select (select count(*) from public.recurring_seder_exceptions) || ' ' || (select count(*) from public.study_sessions where updated_at > created_at)$q$), 'norow@2');
select pg_temp.t('KEEP unmatching still removes the sessions', pg_temp.play(array[
  $q$service: delete from public.connect_requests where id = '10000000-0000-0000-0000-0000000000ab'$q$],
  $q$select count(*)::text from public.study_sessions$q$), '1');
select pg_temp.t('KEEP the remaining member''s history line when an account is deleted', pg_temp.play(array[
  $q$owner: delete from auth.users where id::text like '%0b'$q$],
  $q$select (select count(*) from public.session_history where member_id::text like '%0a') || ' ' || (select count(*) from public.study_sessions)$q$), '1 1');
select pg_temp.t('KEEP the server''s own login can still correct a session', pg_temp.play(array[
  $q$service: update public.study_sessions set scheduled_at = '2090-02-01 20:00+00' where id = '20000000-0000-0000-0000-000000000001'$q$]), 'ok');

-- ─── asking to move a confirmed session (needs 0075) ────────────────────
select exists (select 1 from information_schema.columns where table_schema = 'public'
  and table_name = 'study_sessions' and column_name = 'replaces_session_id') as has_0075 \gset
\if :has_0075
create function pg_temp.ask(who text, at text, target text default '20000000-0000-0000-0000-000000000001', id text default '30000000-0000-0000-0000-000000000001', conn text default 'ab') returns text
language sql as $$ select format('%s: insert into public.study_sessions (id, connect_request_id, proposed_by, scheduled_at, replaces_session_id) values (%L, %L, %L, %L, %L)',
  who, id, '10000000-0000-0000-0000-0000000000' || conn, '00000000-0000-0000-0000-00000000000' || lower(who), at, target) $$;
create function pg_temp.set_status(who text, id text, s text) returns text
language sql as $$ select format('%s: update public.study_sessions set status = %L where id = %L', who, s, id) $$;
\set R1 '''30000000-0000-0000-0000-000000000001'''
\set state 'select string_agg(right(id::text, 1) || left(id::text, 1) || '':'' || status, '' '' order by id) from public.study_sessions where id in (''20000000-0000-0000-0000-000000000001'', ''30000000-0000-0000-0000-000000000001'', ''30000000-0000-0000-0000-000000000002'')'

select pg_temp.t('MOVE asking leaves the confirmed session as it was', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00')], :'state'), '12:confirmed 13:proposed');
select pg_temp.t('MOVE either side may ask', pg_temp.play(array[
  pg_temp.ask('B', '2090-02-01 20:00+00')], :'state'), '12:confirmed 13:proposed');
select pg_temp.t('MOVE declining keeps the original', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'), pg_temp.set_status('B', :R1, 'cancelled')], :'state'), '12:confirmed 13:cancelled');
select pg_temp.t('MOVE withdrawing keeps the original', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'), pg_temp.set_status('A', :R1, 'cancelled')], :'state'), '12:confirmed 13:cancelled');
select pg_temp.t('MOVE agreeing swaps the two in one step', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'), pg_temp.set_status('B', :R1, 'confirmed')], :'state'), '12:cancelled 13:confirmed');
select pg_temp.t('MOVE the asker cannot agree for the other side', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'), pg_temp.set_status('A', :R1, 'confirmed')]), 'refused@2:42501');
select pg_temp.t('MOVE a counter-suggestion, then agreement', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'),
  $q$B: update public.study_sessions set scheduled_at = '2090-02-03 20:00+00', proposed_by = '00000000-0000-0000-0000-00000000000b', status = 'proposed' where id = '30000000-0000-0000-0000-000000000001'$q$,
  pg_temp.set_status('A', :R1, 'confirmed')], :'state'), '12:cancelled 13:confirmed');
select pg_temp.t('MOVE the agreed time can be moved again, and back to the first time', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'), pg_temp.set_status('B', :R1, 'confirmed'),
  pg_temp.ask('B', '2090-01-03 20:00+00', '30000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002'),
  pg_temp.set_status('A', '30000000-0000-0000-0000-000000000002', 'confirmed')], :'state'), '12:cancelled 13:cancelled 23:confirmed');
select pg_temp.t('MOVE only one open request at a time', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'),
  pg_temp.ask('B', '2090-02-02 20:00+00', id => '30000000-0000-0000-0000-000000000002')]), 'refused@2:23505');
select pg_temp.t('MOVE after a decline you may ask again', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'), pg_temp.set_status('B', :R1, 'cancelled'),
  pg_temp.ask('A', '2090-02-02 20:00+00', id => '30000000-0000-0000-0000-000000000002')], :'state'), '12:confirmed 13:cancelled 23:proposed');
select pg_temp.t('MOVE cancelling the original also withdraws the open request', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'), pg_temp.set_status('B', '20000000-0000-0000-0000-000000000001', 'cancelled')], :'state'), '12:cancelled 13:cancelled');
select pg_temp.t('MOVE a session in another connection', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00', '20000000-0000-0000-0000-000000000005')]), 'refused@1:42501');
select pg_temp.t('MOVE a stranger asks', pg_temp.play(array[
  pg_temp.ask('C', '2090-02-01 20:00+00')]), 'refused@1:42501');
select pg_temp.t('MOVE a session that is only proposed', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00', '20000000-0000-0000-0000-000000000002')]), 'refused@1:42501');
select pg_temp.t('MOVE a session that already happened', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00', '20000000-0000-0000-0000-000000000004')]), 'refused@1:42501');
select pg_temp.t('MOVE to the same time', pg_temp.play(array[
  pg_temp.ask('A', '2090-01-03 20:00+00')]), 'refused@1:23505');
select pg_temp.t('MOVE point an ordinary proposal at a confirmed session afterwards', pg_temp.play(array[
  $q$B: update public.study_sessions set replaces_session_id = '20000000-0000-0000-0000-000000000001' where id = '20000000-0000-0000-0000-000000000002'$q$]), 'refused@1:42501');
select pg_temp.t('MOVE detach an open request from its original', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'),
  $q$A: update public.study_sessions set replaces_session_id = null where id = '30000000-0000-0000-0000-000000000001'$q$]), 'refused@2:42501');
select pg_temp.t('MOVE agreed after the original has passed: the past stays as it was', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'),
  $q$service: update public.study_sessions set scheduled_at = '2020-02-02 20:00+00' where id = '20000000-0000-0000-0000-000000000001'$q$,
  pg_temp.set_status('B', :R1, 'confirmed')], :'state'), '12:confirmed 13:confirmed');
select pg_temp.t('MOVE unmatching as a member with a request open', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'),
  $q$A: delete from public.connect_requests where id = '10000000-0000-0000-0000-0000000000ab'$q$],
  $q$select count(*)::text from public.study_sessions$q$), '1');
select pg_temp.t('MOVE deleting an account with a request open', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'),
  $q$owner: delete from auth.users where id::text like '%0b'$q$],
  $q$select (select count(*) from public.session_history where member_id::text like '%0a') || ' ' || (select count(*) from public.study_sessions)$q$), '1 1');
select pg_temp.t('MOVE cannot ask, or agree, with a suspended member', pg_temp.play(array[
  pg_temp.ask('A', '2090-02-01 20:00+00'),
  $q$service: update public.profiles set suspended = true where id::text like '%0a'$q$,
  pg_temp.set_status('B', :R1, 'confirmed')]), 'refused@3:42501');
select pg_temp.t('MOVE a suspended member can still cancel, and that withdraws the request', pg_temp.play(array[
  pg_temp.ask('B', '2090-02-01 20:00+00'),
  $q$service: update public.profiles set suspended = true where id::text like '%0a'$q$,
  pg_temp.set_status('A', '20000000-0000-0000-0000-000000000001', 'cancelled')], :'state'), '12:cancelled 13:cancelled');
-- Contact details are shown while a confirmed session exists: they must not flicker off while a request is open.
select pg_temp.t('MOVE contact details stay visible while a request is open', pg_temp.sees(array[
  pg_temp.set_status('A', '20000000-0000-0000-0000-000000000004', 'cancelled'), pg_temp.ask('A', '2090-02-01 20:00+00')]), 'done:1');
select pg_temp.t('MOVE contact details stay visible after the swap', pg_temp.sees(array[
  pg_temp.set_status('A', '20000000-0000-0000-0000-000000000004', 'cancelled'), pg_temp.ask('A', '2090-02-01 20:00+00'),
  pg_temp.set_status('B', :R1, 'confirmed')]), 'done:1');
\endif

-- ─── report ─────────────────────────────────────────────────────────────
select case when got = want then 'PASS' else 'FAIL' end as result, label, got, want from results;
select count(*) filter (where got = want) as passed, count(*) filter (where got is distinct from want) as failed from results;
do $$ begin
  if exists (select 1 from results where got is distinct from want) then
    raise exception 'session agreement tests failed';
  end if;
end $$;
