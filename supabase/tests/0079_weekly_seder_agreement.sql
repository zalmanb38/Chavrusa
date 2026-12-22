-- Behaviour test for migration 0079 (an agreed weekly time changes only by agreement).
-- THROWAWAY Postgres only (full chain plus the auth/storage shim), never production.
-- Synthetic users only. Run it with scripts/test-weekly-seder-agreement-db.mjs.
--
-- Every call is made as a signed-in member through the same role and functions
-- the API uses, so a PASS means a direct API call gets the same answer.
-- Each scenario is rolled back, so the fixtures stay the same for every check.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
set timezone = 'UTC';

create temp table results (label text, got text, want text);

-- Runs `steps` in order, each as its own member ('A: select ...'), then reads
-- `probe` as the table owner, and rolls everything back. A refused step ends
-- the scenario: 'refused@<step>:<message>'.
create function pg_temp.play(steps text[], probe text) returns text
language plpgsql as $$
declare
  s text; i int := 0; n bigint; r text; who text;
begin
  begin
    foreach s in array steps loop
      i := i + 1;
      who := split_part(s, ': ', 1);
      perform set_config('request.jwt.claim.sub', case when length(who) = 1 then '00000000-0000-0000-0000-00000000000' || lower(who) else '' end, true);
      perform set_config('request.jwt.claim.role', case who when 'anon' then 'anon' when 'service' then 'service_role' else 'authenticated' end, true);
      perform set_config('role', case who when 'anon' then 'anon' when 'service' then 'service_role' else 'authenticated' end, true);
      begin
        execute substr(s, length(who) + 3);
        get diagnostics n = row_count;
      exception when others then
        raise exception 'done:refused@%:%', i, sqlerrm;
      end;
      if n = 0 then raise exception 'done:norow@%', i; end if;
    end loop;
    perform set_config('role', 'postgres', true);
    execute probe into r;
    raise exception 'done:%', coalesce(r, 'null');
  exception when others then
    if sqlerrm like 'done:%' then r := substr(sqlerrm, 6); else r := 'ERROR ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  return r;
end $$;
create function pg_temp.t(label text, got text, want text) returns void
language sql as $$ insert into results values (label, got, want) $$;

-- ─── fixtures ───────────────────────────────────────────────────────────
-- A and B are chavrusas with an agreed weekly seder: 20:00 UTC for 60 minutes,
-- on the weekday three days from now. The week after is already moved, by
-- agreement, to a day later at 18:00. A and C are chavrusas with no weekly seder.
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x || '@example.invalid', '{"age_confirmed": true}' from unnest(array['a','b','c','d']) x;
set role service_role; select set_config('request.jwt.claim.role', 'service_role', false) as svc;
update public.profiles set name = 'Member ' || right(id::text, 1), topics = '{chumash}';
update public.profiles set is_admin = true where id::text like '%d';
insert into public.connect_requests (id, requester_id, recipient_id, status) values
 ('10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'accepted'),
 ('10000000-0000-0000-0000-0000000000ac', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', 'accepted');
insert into public.recurring_sedarim (id, connect_request_id, created_by, zone, weekday, start_local, minutes, starts_on)
values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000b',
        'UTC', extract(dow from current_date + 3)::int, '20:00', 60, current_date);
insert into public.recurring_seder_exceptions (series_id, local_date, kind, moved_start_at)
values ('40000000-0000-0000-0000-000000000001', current_date + 10, 'move', (current_date + 11) + time '18:00');
reset role; select set_config('request.jwt.claim.role', '', false) as unsvc;

-- What A and B have AGREED: weekly time, then each changed week (day offsets from today).
create function pg_temp.agreed() returns text language sql as $$
  select coalesce((select 'day' || (weekday - extract(dow from current_date)::int + 7) % 7 || ' ' || to_char(start_local, 'HH24:MI') || '/' || minutes || coalesce(' paused' || (paused_until - current_date), '')
                     from public.recurring_sedarim where connect_request_id::text like '%ab' and ends_on is null), 'none')
      || coalesce((select string_agg(' ' || (local_date - current_date) || ':' || kind || coalesce('@' || (moved_start_at::date - current_date) || to_char(moved_start_at, ' HH24:MI'), ''), '' order by local_date)
                     from public.recurring_seder_exceptions e join public.recurring_sedarim s on s.id = e.series_id and s.ends_on is null), '') $$;
\set agreed 'select pg_temp.agreed()'
\set same 'day3 20:00/60 10:move@11 18:00'

create function pg_temp.save(who text, day int, at text, mins int default 60, conn text default 'ab') returns text language sql as $$
  select format('%s: select public.recurring_seder_save(%L, ''UTC'', extract(dow from current_date + %s)::int, %L, %s, current_date)', who, '10000000-0000-0000-0000-0000000000' || conn, day, at, mins) $$;
create function pg_temp.week(who text, day int, kind text, moved text default null) returns text language sql as $$
  select format('%s: select public.recurring_seder_exception(''40000000-0000-0000-0000-000000000001'', current_date + %s, %L, %s)', who, day, kind, coalesce(moved, 'null')) $$;
create function pg_temp.pause(who text, until text) returns text language sql as $$
  select format('%s: select public.recurring_seder_pause(''40000000-0000-0000-0000-000000000001'', %s)', who, until) $$;
create function pg_temp.fin(who text) returns text language sql as $$
  select who || ': select public.recurring_seder_end(''40000000-0000-0000-0000-000000000001'')' $$;

-- ─── attacks: one member alone must not change what both agreed ─────────
select pg_temp.t('ATTACK change the weekly time alone', pg_temp.play(array[pg_temp.save('A', 3, '21:00')], :'agreed'), :'same');
select pg_temp.t('ATTACK change the weekly day alone', pg_temp.play(array[pg_temp.save('B', 5, '20:00')], :'agreed'), :'same');
select pg_temp.t('ATTACK change the length alone', pg_temp.play(array[pg_temp.save('A', 3, '20:00', 30)], :'agreed'), :'same');
select pg_temp.t('ATTACK change the zone alone', pg_temp.play(array[
  $q$A: select public.recurring_seder_save('10000000-0000-0000-0000-0000000000ab', 'Asia/Jerusalem', extract(dow from current_date + 3)::int, '20:00', 60, (now() at time zone 'Asia/Jerusalem')::date)$q$],
  $q$select zone from public.recurring_sedarim$q$), 'UTC');
select pg_temp.t('ATTACK wipe an agreed move by saving the same weekly time again', pg_temp.play(array[pg_temp.save('A', 3, '20:00')], :'agreed'), :'same');
select pg_temp.t('ATTACK move one week alone', pg_temp.play(array[pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$)], :'agreed'), :'same');
select pg_temp.t('ATTACK move an already moved week again alone', pg_temp.play(array[pg_temp.week('B', 10, 'move', $q$(current_date + 12) + time '19:00'$q$)], :'agreed'), :'same');
select pg_temp.t('ATTACK undo an agreed move alone', pg_temp.play(array[pg_temp.week('A', 10, 'clear')], :'agreed'), :'same');
select pg_temp.t('ATTACK undo an agreed move by skipping and restoring', pg_temp.play(array[pg_temp.week('A', 10, 'skip'), pg_temp.week('A', 10, 'clear')], :'agreed'), :'same');
select pg_temp.t('ATTACK end the seder and set another time alone', pg_temp.play(array[pg_temp.fin('A'), pg_temp.save('A', 3, '21:00')], :'agreed'), 'none');
select pg_temp.t('ATTACK set the first weekly time alone', pg_temp.play(array[pg_temp.save('A', 3, '21:00', 60, 'ac')],
  $q$select count(*) from public.recurring_sedarim where connect_request_id::text like '%ac'$q$), '0');

-- ─── what either member may do alone ────────────────────────────────────
select pg_temp.t('ALONE skip a week', pg_temp.play(array[pg_temp.week('A', 3, 'skip')], :'agreed'), 'day3 20:00/60 3:skip 10:move@11 18:00');
select pg_temp.t('ALONE restore a skipped week, whoever skipped it', pg_temp.play(array[pg_temp.week('A', 3, 'skip'), pg_temp.week('B', 3, 'clear')], :'agreed'), :'same');
select pg_temp.t('ALONE pause', pg_temp.play(array[pg_temp.pause('B', 'current_date + 20')], :'agreed'), 'day3 20:00/60 paused20 10:move@11 18:00');
select pg_temp.t('ALONE resume', pg_temp.play(array[pg_temp.pause('B', 'current_date + 20'), pg_temp.pause('A', 'null')], :'agreed'), :'same');
select pg_temp.t('ALONE end', pg_temp.play(array[pg_temp.fin('B')], :'agreed'), 'none');
select pg_temp.t('ALONE ending keeps the history', pg_temp.play(array[pg_temp.fin('B')], 'select count(*) from public.recurring_sedarim where ends_on = current_date'), '1');

-- ─── refused outright ───────────────────────────────────────────────────
select pg_temp.t('REFUSED stranger saves', pg_temp.play(array[pg_temp.save('C', 3, '21:00')], :'agreed'), 'refused@1:not_found');
select pg_temp.t('REFUSED admin who is not a member of it saves', pg_temp.play(array[pg_temp.save('D', 3, '21:00')], :'agreed'), 'refused@1:not_found');
select pg_temp.t('REFUSED stranger skips', pg_temp.play(array[pg_temp.week('C', 3, 'skip')], :'agreed'), 'refused@1:not_found');
select pg_temp.t('REFUSED stranger ends', pg_temp.play(array[pg_temp.fin('C')], :'agreed'), 'refused@1:not_found');
select pg_temp.t('REFUSED signed out', pg_temp.play(array[pg_temp.fin('anon')], :'agreed'), 'refused@1:permission denied for function recurring_seder_end');
select pg_temp.t('REFUSED wrong weekday', pg_temp.play(array[pg_temp.week('A', 4, 'skip')], :'agreed'), 'refused@1:invalid_date');
select pg_temp.t('REFUSED move too far away', pg_temp.play(array[pg_temp.week('A', 3, 'move', $q$(current_date + 9) + time '19:00'$q$)], :'agreed'), 'refused@1:invalid_move');
select pg_temp.t('REFUSED move without a time', pg_temp.play(array[pg_temp.week('A', 3, 'move')], :'agreed'), 'refused@1:invalid_move');
select pg_temp.t('REFUSED suspended member', pg_temp.play(array[
  $q$service: update public.profiles set suspended = true where id::text like '%0a'$q$, pg_temp.save('A', 3, '21:00')], :'agreed'), 'refused@2:not_allowed');
select pg_temp.t('REFUSED direct write to the weekly time', pg_temp.play(array[$q$A: update public.recurring_sedarim set start_local = '21:00'$q$], :'agreed'), 'refused@1:permission denied for table recurring_sedarim');
select pg_temp.t('REFUSED direct write to a week', pg_temp.play(array[$q$A: delete from public.recurring_seder_exceptions$q$], :'agreed'), 'refused@1:permission denied for table recurring_seder_exceptions');

-- ─── agreement (only once 0079 is there) ────────────────────────────────
select to_regclass('public.recurring_seder_suggestions') is not null as has79 \gset
\if :has79
-- What is agreed, then what is open and by whom.
create function pg_temp.state() returns text language sql as $$
  select pg_temp.agreed() || ' |' || coalesce((select string_agg(' ' || coalesce((local_date - current_date)::text, 'weekly') || ' by ' || upper(right(suggested_by::text, 1)), '' order by local_date nulls first)
    from public.recurring_seder_suggestions where connect_request_id::text like '%ab'), '') $$;
\set state 'select pg_temp.state()'
-- Answers the open suggestion for a week (null: the weekly time).
create function pg_temp.answer(who text, ok boolean, day int default null, conn text default 'ab') returns text language sql as $$
  select format('%s: select public.recurring_seder_answer((select id from public.recurring_seder_suggestions where connect_request_id = %L and local_date is not distinct from current_date + %s::int), %s)', who, '10000000-0000-0000-0000-0000000000' || conn, coalesce(day::text, 'null'), case when ok then 'true' else 'false' end) $$;

select pg_temp.t('AGREE the first weekly time: open until answered', pg_temp.play(array[pg_temp.fin('A'), pg_temp.save('A', 3, '21:00')], :'state'), 'none | weekly by A');
select pg_temp.t('AGREE the first weekly time: accepted', pg_temp.play(array[pg_temp.fin('A'), pg_temp.save('A', 3, '21:00', 45), pg_temp.answer('B', true)], :'state'), 'day3 21:00/45 |');
select pg_temp.t('AGREE a new weekly time: accepted, old changed weeks go', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), pg_temp.answer('B', true)], :'state'), 'day4 21:00/60 |');
select pg_temp.t('AGREE a new weekly time keeps the same series', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), pg_temp.answer('B', true)], 'select string_agg(id::text, '','') from public.recurring_sedarim'), '40000000-0000-0000-0000-000000000001');
select pg_temp.t('AGREE a new weekly time: declined, nothing changes', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), pg_temp.answer('B', false)], :'state'), :'same' || ' |');
select pg_temp.t('AGREE a new weekly time: withdrawn, nothing changes', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), pg_temp.answer('A', false)], :'state'), :'same' || ' |');
select pg_temp.t('AGREE a move: accepted', pg_temp.play(array[pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$), pg_temp.answer('B', true, 3)], :'state'), 'day3 20:00/60 3:move@4 19:00 10:move@11 18:00 |');
select pg_temp.t('AGREE a move: declined', pg_temp.play(array[pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$), pg_temp.answer('B', false, 3)], :'state'), :'same' || ' |');
select pg_temp.t('AGREE back to the usual time: asked, then accepted', pg_temp.play(array[pg_temp.week('A', 10, 'clear'), pg_temp.answer('B', true, 10)], :'state'), 'day3 20:00/60 |');
select pg_temp.t('AGREE back to the usual time: open until answered', pg_temp.play(array[pg_temp.week('A', 10, 'clear')], :'state'), :'same' || ' | 10 by A');
select pg_temp.t('AGREE two weeks and the weekly time can be open together', pg_temp.play(array[
  pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$), pg_temp.week('B', 17, 'move', $q$(current_date + 18) + time '19:00'$q$), pg_temp.save('B', 4, '21:00')], :'state'), :'same' || ' | weekly by B 3 by A 17 by B');
select pg_temp.t('AGREE accepting a new weekly time clears suggestions about old weeks', pg_temp.play(array[
  pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$), pg_temp.save('B', 4, '21:00'), pg_temp.answer('A', true)], :'state'), 'day4 21:00/60 |');
select pg_temp.t('AGREE a counter-suggestion passes the turn back', pg_temp.play(array[
  pg_temp.save('A', 4, '21:00'), pg_temp.save('B', 4, '22:00'), pg_temp.answer('A', true)], :'state'), 'day4 22:00/60 |');
select pg_temp.t('AGREE saving the time already agreed suggests nothing', pg_temp.play(array[pg_temp.save('A', 3, '20:00')], :'state'), :'same' || ' |');
select pg_temp.t('AGREE moving to the time already agreed suggests nothing', pg_temp.play(array[pg_temp.week('A', 10, 'move', $q$(current_date + 11) + time '18:00'$q$)], :'state'), :'same' || ' |');
select pg_temp.t('AGREE a change accepted during a pause keeps the pause', pg_temp.play(array[
  pg_temp.pause('A', 'current_date + 20'), pg_temp.save('A', 4, '21:00'), pg_temp.answer('B', true)], :'state'), 'day4 21:00/60 paused20 |');

select pg_temp.t('ALONE skipping a week withdraws the open move for it', pg_temp.play(array[
  pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$), pg_temp.week('B', 3, 'skip')], :'state'), 'day3 20:00/60 3:skip 10:move@11 18:00 |');
select pg_temp.t('ALONE pausing withdraws open moves for the paused weeks only', pg_temp.play(array[
  pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$), pg_temp.week('A', 17, 'move', $q$(current_date + 18) + time '19:00'$q$), pg_temp.pause('B', 'current_date + 12')], :'state'), 'day3 20:00/60 paused12 10:move@11 18:00 | 17 by A');
select pg_temp.t('ALONE skipping a moved week remembers its time', pg_temp.play(array[pg_temp.week('A', 10, 'skip')], :'state'), 'day3 20:00/60 10:skip@11 18:00 |');
select pg_temp.t('ALONE ending withdraws everything open', pg_temp.play(array[
  pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$), pg_temp.save('A', 4, '21:00'), pg_temp.fin('B')], :'state'), 'none |');

select pg_temp.t('ATTACK accept my own weekly time', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), pg_temp.answer('A', true)], :'state'), 'refused@2:not_allowed');
select pg_temp.t('ATTACK accept my own move', pg_temp.play(array[pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$), pg_temp.answer('A', true, 3)], :'state'), 'refused@2:not_allowed');
select pg_temp.t('ATTACK a null answer is not a yes', pg_temp.play(array[pg_temp.save('A', 4, '21:00'),
  $q$B: select public.recurring_seder_answer((select id from public.recurring_seder_suggestions), null)$q$], :'state'), :'same' || ' |');
-- A stranger knows the id (say, from a leaked link) and still gets nothing.
create function pg_temp.sid() returns uuid language sql security definer as $$ select id from public.recurring_seder_suggestions $$;
select pg_temp.t('ATTACK stranger accepts', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), 'C: select public.recurring_seder_answer(pg_temp.sid(), true)'], :'state'), 'refused@2:not_found');
select pg_temp.t('ATTACK stranger declines', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), 'C: select public.recurring_seder_answer(pg_temp.sid(), false)'], :'state'), 'refused@2:not_found');
select pg_temp.t('ATTACK admin outside the connection accepts', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), 'D: select public.recurring_seder_answer(pg_temp.sid(), true)'], :'state'), 'refused@2:not_found');
select pg_temp.t('ATTACK signed out accepts', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), 'anon: select public.recurring_seder_answer(pg_temp.sid(), true)'], :'state'), 'refused@2:permission denied for function recurring_seder_answer');
select pg_temp.t('ATTACK stranger reads suggestions', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), 'C: select 1 from public.recurring_seder_suggestions'], :'state'), 'norow@2');
select pg_temp.t('ATTACK admin outside the connection reads suggestions', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), 'D: select 1 from public.recurring_seder_suggestions'], :'state'), 'norow@2');
select pg_temp.t('ATTACK write a suggestion as the other member', pg_temp.play(array[
  $q$A: insert into public.recurring_seder_suggestions (connect_request_id, suggested_by, zone, weekday, start_local, minutes, starts_on) values ('10000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000b', 'UTC', 1, '21:00', 60, current_date)$q$], :'state'), 'refused@1:permission denied for table recurring_seder_suggestions');
select pg_temp.t('ATTACK edit an open suggestion before it is accepted', pg_temp.play(array[pg_temp.save('A', 4, '21:00'),
  $q$A: update public.recurring_seder_suggestions set start_local = '05:00'$q$], :'state'), 'refused@2:permission denied for table recurring_seder_suggestions');
select pg_temp.t('ATTACK call the helpers directly', pg_temp.play(array[$q$A: select private.seder_active('40000000-0000-0000-0000-000000000001')$q$], :'state'), 'refused@1:permission denied for function seder_active');

select pg_temp.t('REFUSED accept with a suspended member', pg_temp.play(array[pg_temp.save('A', 4, '21:00'),
  $q$service: update public.profiles set suspended = true where id::text like '%0a'$q$, pg_temp.answer('B', true)], :'state'), 'refused@3:not_allowed');
select pg_temp.t('REFUSED accept a move whose time has passed', pg_temp.play(array[pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$),
  $q$service: update public.recurring_seder_suggestions set moved_start_at = now() - interval '1 minute'$q$, pg_temp.answer('B', true, 3)], :'state'), 'refused@3:invalid_move');
select pg_temp.t('AGREE an old suggestion starts from today, not in the past', pg_temp.play(array[pg_temp.save('A', 4, '21:00'),
  $q$service: update public.recurring_seder_suggestions set starts_on = current_date - 30$q$, pg_temp.answer('B', true)], 'select starts_on = current_date from public.recurring_sedarim'), 'true');
select pg_temp.t('LEAVING removes suggestions with the connection', pg_temp.play(array[pg_temp.save('A', 4, '21:00'),
  $q$service: delete from public.connect_requests where id::text like '%ab'$q$], 'select count(*) from public.recurring_seder_suggestions'), '0');

-- What the other member is asked to accept must be what the page can show.
create function pg_temp.raw(zone text, at text, starts text) returns text language sql as $$
  select format('A: select public.recurring_seder_save(''10000000-0000-0000-0000-0000000000ab'', %L, 1, %L, 60, %s)', zone, at, starts) $$;
select pg_temp.t('HIDDEN a start date months away', pg_temp.play(array[pg_temp.raw('UTC', '21:00', 'current_date + 360')], :'state'), 'refused@1:invalid_start');
select pg_temp.t('HIDDEN a start date within the week is fine', pg_temp.play(array[pg_temp.raw('UTC', '21:00', 'current_date + 7')], :'state'), :'same' || ' | weekly by A');
select pg_temp.t('HIDDEN 24:00', pg_temp.play(array[pg_temp.raw('UTC', '24:00', 'current_date')], :'state'), 'refused@1:invalid_schedule');
select pg_temp.t('HIDDEN seconds', pg_temp.play(array[pg_temp.raw('UTC', '20:00:59', 'current_date')], :'state'), 'refused@1:invalid_schedule');
select pg_temp.t('HIDDEN seconds in a move', pg_temp.play(array[pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00:30'$q$)], :'state'), 'refused@1:invalid_move');
select pg_temp.t('HIDDEN a zone no browser knows', pg_temp.play(array[pg_temp.raw(z, '21:00', 'current_date')], :'state'), 'refused@1:invalid_zone')
  from unnest(array['posix/America/New_York', 'right/UTC', 'localtime', 'posixrules', 'Factory']) z where z in (select name from pg_timezone_names);

-- With 0077 in the chain, its notices follow by themselves: the member who did not act is told.
select to_regclass('public.notification_events') is not null as has77 \gset
\if :has77
\set told 'select string_agg(kind || '' to '' || upper(right(user_id::text, 1)), '','' order by kind) from public.notification_events'
select pg_temp.t('TOLD skip', pg_temp.play(array[pg_temp.week('A', 3, 'skip')], :'told'), 'series_skipped to B');
select pg_temp.t('TOLD end', pg_temp.play(array[pg_temp.fin('B')], :'told'), 'series_ended to A');
select pg_temp.t('TOLD pause', pg_temp.play(array[pg_temp.pause('B', 'current_date + 20')], :'told'), 'series_paused to A');
select pg_temp.t('TOLD accepted weekly time', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), pg_temp.answer('B', true)], :'told'), 'series_changed to A');
select pg_temp.t('TOLD accepted move', pg_temp.play(array[pg_temp.week('A', 3, 'move', $q$(current_date + 4) + time '19:00'$q$), pg_temp.answer('B', true, 3)], :'told'), 'series_moved to A');
select pg_temp.t('TOLD nothing for a suggestion or a decline', pg_temp.play(array[pg_temp.save('A', 4, '21:00'), pg_temp.answer('B', false)], :'told'), 'null');
\endif
\endif

-- ─── report ─────────────────────────────────────────────────────────────
select case when got = want then 'PASS' else 'FAIL' end as result, label, got, want from results;
select count(*) filter (where got = want) as passed, count(*) filter (where got is distinct from want) as failed from results;
do $$ begin
  if exists (select 1 from results where got is distinct from want) then
    raise exception 'weekly seder agreement tests failed';
  end if;
end $$;
