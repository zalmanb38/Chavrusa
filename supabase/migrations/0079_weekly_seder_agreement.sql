-- 0079: an agreed weekly learning time changes only when both members agree. NOT APPLIED; needs Zalman's explicit approval.
--
-- Until now (0063) either member could set, move or change the weekly seder
-- alone. Zalman's rule (22 Dec 2026): either member may skip, pause or end
-- alone; a new or different TIME needs the other member's agreement.
--
--   alone      skip a week, pause, end; and put back what was already agreed
--              (restore a skipped week, resume)
--   agreement  the first weekly time; a different day, time, length or zone;
--              moving one week; putting a moved week back to the usual time
--
-- A time that needs agreement is stored as a SUGGESTION beside the seder and
-- changes nothing until the other member accepts it. At most one is open for
-- the weekly time and one for each week; suggesting again for the same one
-- replaces it (that is also how a counter-suggestion works). A declined or
-- withdrawn suggestion is deleted and the seder stays as it was.
--
-- The functions keep their names and arguments, so a page opened before this
-- migration still works: what it saves becomes a suggestion.
-- Existing weekly sedarim and moved weeks count as agreed and are not touched.
--
-- Locking: every function locks the connection's row first, so two members
-- acting at once are handled one after the other.
--
-- Preflight: requires 0063. Independent of 0076, 0077 and 0078; with 0077 its
-- triggers report accepted changes, skips, pauses and endings by themselves.
-- Safe to re-run. Rollback: docs/operations/rollbacks/0079-rollback.sql

create table if not exists public.recurring_seder_suggestions (
  id                 uuid primary key default gen_random_uuid(),
  connect_request_id uuid not null references public.connect_requests(id) on delete cascade,
  series_id          uuid references public.recurring_sedarim(id) on delete cascade, -- null: the first weekly time
  suggested_by       uuid not null references public.profiles(id) on delete cascade,
  local_date         date,         -- null: the weekly time itself; otherwise that one week
  zone               text,
  weekday            smallint check (weekday between 0 and 6),
  start_local        time,
  minutes            smallint check (minutes between 15 and 240),
  starts_on          date,
  moved_start_at     timestamptz,  -- one week only; null: back to the usual time
  created_at         timestamptz not null default now(),
  constraint recurring_seder_suggestions_shape check (
    case when local_date is null
      then num_nulls(zone, weekday, start_local, minutes, starts_on) = 0 and moved_start_at is null
      else num_nonnulls(zone, weekday, start_local, minutes, starts_on) = 0 and series_id is not null
    end)
);
create unique index if not exists recurring_seder_suggestions_one_open
  on public.recurring_seder_suggestions (connect_request_id, local_date) nulls not distinct;
create index if not exists recurring_seder_suggestions_series on public.recurring_seder_suggestions (series_id);
create index if not exists recurring_seder_suggestions_by on public.recurring_seder_suggestions (suggested_by);

alter table public.recurring_seder_suggestions enable row level security;
revoke all on public.recurring_seder_suggestions from public, anon, authenticated;
grant select on public.recurring_seder_suggestions to authenticated;
grant all on public.recurring_seder_suggestions to service_role;
drop policy if exists "participants read suggestions" on public.recurring_seder_suggestions;
create policy "participants read suggestions" on public.recurring_seder_suggestions
  for select to authenticated using (exists (
    select 1 from public.connect_requests cr
    where cr.id = recurring_seder_suggestions.connect_request_id and cr.status = 'accepted'
      and (select auth.uid()) in (cr.requester_id, cr.recipient_id)));

-- A skipped week remembers the time it had been moved to. Without this, one
-- member could undo an agreed move alone by skipping the week and restoring it.
alter table public.recurring_seder_exceptions drop constraint if exists recurring_seder_exceptions_check;
alter table public.recurring_seder_exceptions drop constraint if exists recurring_seder_exceptions_moved_time;
alter table public.recurring_seder_exceptions add constraint recurring_seder_exceptions_moved_time
  check (kind <> 'move' or moved_start_at is not null);

-- Who may act (0063's guard), then one at a time per connection. The lock is on
-- the connection's own row, taken before anything about the seder, so ending the
-- connection at the same moment waits its turn too and cannot deadlock. It does
-- not hold up messages or sessions on the connection.
create or replace function private.seder_lock(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seder_guard(p_request);
  -- Both profiles before the connection: the order account deletion takes them in.
  perform 1 from public.profiles p
     join public.connect_requests cr on p.id in (cr.requester_id, cr.recipient_id)
    where cr.id = p_request order by p.id for key share of p;
  perform 1 from public.connect_requests where id = p_request for no key update;
  perform private.seder_guard(p_request);  -- again: the wait may have changed the answer
end;
$$;
revoke all on function private.seder_lock(uuid) from public, anon, authenticated;

-- The active series, locked, for a member allowed to act on it.
create or replace function private.seder_active(p_series uuid)
returns public.recurring_sedarim
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.recurring_sedarim%rowtype;
begin
  select * into s from public.recurring_sedarim where id = p_series and ends_on is null;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform private.seder_lock(s.connect_request_id);
  -- Read again: it may have changed or ended while this call waited.
  select * into s from public.recurring_sedarim where id = p_series and ends_on is null for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return s;
end;
$$;
revoke all on function private.seder_active(uuid) from public, anon, authenticated;

-- Suggest the connection's weekly time, or a different one. Returns the
-- suggestion's id, or null when that already is the agreed time.
create or replace function public.recurring_seder_save(
  p_request uuid, p_zone text, p_weekday integer, p_start_local time,
  p_minutes integer, p_starts_on date
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.recurring_sedarim%rowtype;
  v_id uuid;
  v_today date;
begin
  perform private.seder_lock(p_request);
  -- Postgres also knows names no browser does; one of those would break the
  -- other member's page.
  if p_zone ~ '^(posix|right)/' or p_zone in ('localtime', 'posixrules', 'Factory')
     or not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p_zone) then
    raise exception 'invalid_zone' using errcode = '22023';
  end if;
  if p_weekday is null or p_start_local is null or p_minutes is null
     or p_weekday not between 0 and 6 or p_minutes not between 15 and 240
     -- Whole minutes of a day only: the page could not show 24:00, or seconds.
     or p_start_local >= time '24:00' or date_trunc('minute', p_start_local::interval) <> p_start_local::interval then
    raise exception 'invalid_schedule' using errcode = '22023';
  end if;
  v_today := (now() at time zone p_zone)::date;
  -- The other member is shown a day and a time, not a start date, so it has to
  -- mean the coming week. (The page always sends today.)
  if p_starts_on is null or p_starts_on < v_today or p_starts_on > v_today + 7 then
    raise exception 'invalid_start' using errcode = '22023';
  end if;

  select * into s from public.recurring_sedarim
   where connect_request_id = p_request and ends_on is null for update;
  if found and (s.zone, s.weekday::integer, s.start_local, s.minutes::integer)
               = (p_zone, p_weekday, p_start_local, p_minutes) then
    return null;
  end if;

  -- A new id each time, so nobody can accept a time they have not seen.
  delete from public.recurring_seder_suggestions
   where connect_request_id = p_request and local_date is null;
  insert into public.recurring_seder_suggestions
    (connect_request_id, series_id, suggested_by, zone, weekday, start_local, minutes, starts_on)
  values (p_request, s.id, auth.uid(), p_zone, p_weekday, p_start_local, p_minutes, p_starts_on)
  returning id into v_id;
  return v_id;
end;
$$;

-- One week. 'skip' applies at once. 'move' is a suggestion. 'clear' restores a
-- skipped week at once, to the time it had; for a moved week it suggests going
-- back to the usual time.
create or replace function public.recurring_seder_exception(
  p_series uuid, p_local_date date, p_kind text, p_moved timestamptz default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.recurring_sedarim%rowtype;
  x public.recurring_seder_exceptions%rowtype;
  v_today date;
begin
  s := private.seder_active(p_series);
  if p_kind is null or p_kind not in ('skip', 'move', 'clear') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  v_today := (now() at time zone s.zone)::date;
  if p_local_date is null
     or extract(dow from p_local_date)::int <> s.weekday
     or p_local_date < v_today or p_local_date > v_today + 366 then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  select * into x from public.recurring_seder_exceptions
   where series_id = p_series and local_date = p_local_date;

  if p_kind = 'skip' then
    insert into public.recurring_seder_exceptions (series_id, local_date, kind)
    values (p_series, p_local_date, 'skip')
    on conflict (series_id, local_date) do update set kind = 'skip';
    delete from public.recurring_seder_suggestions
     where series_id = p_series and local_date = p_local_date;
  elsif p_kind = 'clear' and x.kind = 'skip' and x.moved_start_at is null then
    delete from public.recurring_seder_exceptions where series_id = p_series and local_date = p_local_date;
  elsif p_kind = 'clear' and x.kind = 'skip' then
    update public.recurring_seder_exceptions set kind = 'move'
     where series_id = p_series and local_date = p_local_date;
  elsif p_kind = 'clear' and x.kind is null then
    return;
  else
    if p_kind = 'clear' then
      p_moved := null;
    -- A moved seder must be in the future and within four days of its week's date.
    elsif p_moved is null or p_moved <= now() or date_trunc('minute', p_moved) <> p_moved
       or abs(extract(epoch from (p_moved - p_local_date::timestamp at time zone s.zone))) > 4 * 86400 then
      raise exception 'invalid_move' using errcode = '22023';
    elsif x.kind = 'move' and x.moved_start_at = p_moved then
      return;
    end if;
    delete from public.recurring_seder_suggestions
     where series_id = p_series and local_date = p_local_date;
    insert into public.recurring_seder_suggestions
      (connect_request_id, series_id, suggested_by, local_date, moved_start_at)
    values (s.connect_request_id, p_series, auth.uid(), p_local_date, p_moved);
    return;  -- nothing about the seder itself has changed
  end if;
  update public.recurring_sedarim set updated_at = now() where id = p_series;
end;
$$;

-- Answer a suggestion. Accepting is only for the member who did not make it;
-- either may turn it down (decline, or withdraw your own).
create or replace function public.recurring_seder_answer(p_suggestion uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.recurring_seder_suggestions%rowtype;
  s public.recurring_sedarim%rowtype;
  v_today date;
begin
  select * into g from public.recurring_seder_suggestions where id = p_suggestion;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform private.seder_lock(g.connect_request_id);
  -- Read again: it may have been answered or replaced while this call waited.
  select * into g from public.recurring_seder_suggestions where id = p_suggestion for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  if p_accept is not true then
    delete from public.recurring_seder_suggestions where id = g.id;
    return;
  end if;
  if g.suggested_by = auth.uid() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  if g.series_id is not null then
    select * into s from public.recurring_sedarim where id = g.series_id and ends_on is null for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  end if;

  if g.local_date is not null then
    v_today := (now() at time zone s.zone)::date;
    if g.local_date < v_today or g.moved_start_at <= now() then
      raise exception 'invalid_move' using errcode = '22023';
    end if;
    if g.moved_start_at is null then
      delete from public.recurring_seder_exceptions
       where series_id = s.id and local_date = g.local_date;
    else
      insert into public.recurring_seder_exceptions (series_id, local_date, kind, moved_start_at)
      values (s.id, g.local_date, 'move', g.moved_start_at)
      on conflict (series_id, local_date) do update set kind = 'move', moved_start_at = excluded.moved_start_at;
    end if;
    delete from public.recurring_seder_suggestions where id = g.id;
    update public.recurring_sedarim set updated_at = now() where id = s.id;
    return;
  end if;

  v_today := (now() at time zone g.zone)::date;
  if g.series_id is null then
    insert into public.recurring_sedarim
      (connect_request_id, created_by, zone, weekday, start_local, minutes, starts_on)
    values (g.connect_request_id, g.suggested_by, g.zone, g.weekday, g.start_local, g.minutes,
            greatest(g.starts_on, v_today));
  else
    update public.recurring_sedarim
       set zone = g.zone, weekday = g.weekday, start_local = g.start_local, minutes = g.minutes,
           starts_on = greatest(g.starts_on, v_today), updated_at = now()
     where id = s.id;
    -- Skipped and moved weeks belong to specific dates of the old weekly time.
    delete from public.recurring_seder_exceptions where series_id = s.id;
  end if;
  -- So do any suggestions about single weeks.
  delete from public.recurring_seder_suggestions where connect_request_id = g.connect_request_id;
end;
$$;

-- Pause until a date, or resume (null). Either member, at once: the agreed
-- time itself does not change.
create or replace function public.recurring_seder_pause(p_series uuid, p_until date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.recurring_sedarim%rowtype;
  v_today date;
begin
  s := private.seder_active(p_series);
  v_today := (now() at time zone s.zone)::date;
  if p_until is not null and (p_until <= v_today or p_until > v_today + 366) then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  update public.recurring_sedarim set paused_until = p_until, updated_at = now() where id = p_series;
  -- Like skipping: a week that is off has no open suggestion.
  delete from public.recurring_seder_suggestions where series_id = p_series and local_date < p_until;
end;
$$;

-- End the series (kept for history). Either member, at once. Starting again
-- needs a new agreement.
create or replace function public.recurring_seder_end(p_series uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.recurring_sedarim%rowtype;
begin
  s := private.seder_active(p_series);
  update public.recurring_sedarim
     set ends_on = (now() at time zone s.zone)::date, updated_at = now()
   where id = p_series;
  delete from public.recurring_seder_suggestions where connect_request_id = s.connect_request_id;
end;
$$;

revoke all on function public.recurring_seder_save(uuid, text, integer, time, integer, date) from public, anon;
revoke all on function public.recurring_seder_exception(uuid, date, text, timestamptz) from public, anon;
revoke all on function public.recurring_seder_answer(uuid, boolean) from public, anon;
revoke all on function public.recurring_seder_pause(uuid, date) from public, anon;
revoke all on function public.recurring_seder_end(uuid) from public, anon;
grant execute on function public.recurring_seder_save(uuid, text, integer, time, integer, date) to authenticated;
grant execute on function public.recurring_seder_exception(uuid, date, text, timestamptz) to authenticated;
grant execute on function public.recurring_seder_answer(uuid, boolean) to authenticated;
grant execute on function public.recurring_seder_pause(uuid, date) to authenticated;
grant execute on function public.recurring_seder_end(uuid) to authenticated;
