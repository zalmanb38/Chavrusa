-- 0063: recurring weekly sedarim (series, per-week exceptions, guarded writes).
--
-- Design: schedule-qa-01/recurring-sedarim-design.md (PR #166). One active
-- series per accepted connection: weekday + wall time + length in ONE anchor
-- IANA zone. Occurrences are computed in the app (src/lib/recurring-seder.ts),
-- never stored. Exceptions: skip a week, move a single week. Pause (until a
-- date) and end are columns on the series.
--
-- All writes go through the five security-definer functions below; the tables
-- have no insert/update/delete policies. Every function requires: signed in,
-- an ACCEPTED connection the caller belongs to, 18+ confirmed and not
-- suspended (private.may_interact), and no suspended party on the connection.
-- Reading is limited to the two participants.
--
-- Preflight: none (new objects). Safe to re-run.
-- Rollback: drop the five functions, then
--   drop table public.recurring_seder_exceptions; drop table public.recurring_sedarim;

create table if not exists public.recurring_sedarim (
  id uuid primary key default gen_random_uuid(),
  connect_request_id uuid not null references public.connect_requests(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  zone text not null,
  weekday smallint not null check (weekday between 0 and 6),
  start_local time not null,
  minutes smallint not null check (minutes between 15 and 240),
  starts_on date not null,
  paused_until date,
  ends_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists recurring_sedarim_one_active_per_connection
  on public.recurring_sedarim (connect_request_id) where ends_on is null;

create table if not exists public.recurring_seder_exceptions (
  series_id uuid not null references public.recurring_sedarim(id) on delete cascade,
  local_date date not null,
  kind text not null check (kind in ('skip', 'move')),
  moved_start_at timestamptz,
  primary key (series_id, local_date),
  check ((kind = 'move') = (moved_start_at is not null))
);

alter table public.recurring_sedarim enable row level security;
alter table public.recurring_seder_exceptions enable row level security;
revoke all on public.recurring_sedarim, public.recurring_seder_exceptions from public, anon, authenticated;
grant select on public.recurring_sedarim, public.recurring_seder_exceptions to authenticated;
grant all on public.recurring_sedarim, public.recurring_seder_exceptions to service_role;

drop policy if exists "participants read series" on public.recurring_sedarim;
create policy "participants read series" on public.recurring_sedarim
  for select to authenticated using (exists (
    select 1 from public.connect_requests cr
    where cr.id = recurring_sedarim.connect_request_id and cr.status = 'accepted'
      and (select auth.uid()) in (cr.requester_id, cr.recipient_id)));

drop policy if exists "participants read exceptions" on public.recurring_seder_exceptions;
create policy "participants read exceptions" on public.recurring_seder_exceptions
  for select to authenticated using (exists (
    select 1 from public.recurring_sedarim s
    join public.connect_requests cr on cr.id = s.connect_request_id
    where s.id = recurring_seder_exceptions.series_id and cr.status = 'accepted'
      and (select auth.uid()) in (cr.requester_id, cr.recipient_id)));

-- Shared guard: raises unless the caller may change a series on this connection.
create or replace function private.seder_guard(p_request uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or not exists (select 1 from public.connect_requests cr
                    where cr.id = p_request and cr.status = 'accepted'
                      and auth.uid() in (cr.requester_id, cr.recipient_id)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not private.may_interact() or private.request_has_suspended_party(p_request) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.seder_guard(uuid) from public, anon;
grant execute on function private.seder_guard(uuid) to authenticated;

-- Create the connection's series, or change its weekday/time/length/zone.
create or replace function public.recurring_seder_save(
  p_request uuid, p_zone text, p_weekday integer, p_start_local time,
  p_minutes integer, p_starts_on date
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_today date;
begin
  perform private.seder_guard(p_request);
  if not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p_zone) then
    raise exception 'invalid_zone' using errcode = '22023';
  end if;
  if p_weekday not between 0 and 6 or p_minutes not between 15 and 240 then
    raise exception 'invalid_schedule' using errcode = '22023';
  end if;
  v_today := (now() at time zone p_zone)::date;
  if p_starts_on is null or p_starts_on < v_today or p_starts_on > v_today + 366 then
    raise exception 'invalid_start' using errcode = '22023';
  end if;

  select s.id into v_id from public.recurring_sedarim s
   where s.connect_request_id = p_request and s.ends_on is null for update;
  if v_id is null then
    insert into public.recurring_sedarim
      (connect_request_id, created_by, zone, weekday, start_local, minutes, starts_on)
    values (p_request, auth.uid(), p_zone, p_weekday, p_start_local, p_minutes, p_starts_on)
    returning id into v_id;
  else
    update public.recurring_sedarim
       set zone = p_zone, weekday = p_weekday, start_local = p_start_local,
           minutes = p_minutes, starts_on = p_starts_on, updated_at = now()
     where id = v_id;
    -- Exceptions belong to specific dates of the old rule.
    delete from public.recurring_seder_exceptions where series_id = v_id;
  end if;
  return v_id;
end;
$$;

-- Skip one week, move one week to another time, or clear either.
create or replace function public.recurring_seder_exception(
  p_series uuid, p_local_date date, p_kind text, p_moved timestamptz default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.recurring_sedarim%rowtype;
  v_today date;
begin
  select * into s from public.recurring_sedarim where id = p_series and ends_on is null for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform private.seder_guard(s.connect_request_id);
  if p_kind not in ('skip', 'move', 'clear') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  v_today := (now() at time zone s.zone)::date;
  if p_local_date is null
     or extract(dow from p_local_date)::int <> s.weekday
     or p_local_date < v_today or p_local_date > v_today + 366 then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  if p_kind = 'clear' then
    delete from public.recurring_seder_exceptions where series_id = p_series and local_date = p_local_date;
  elsif p_kind = 'skip' then
    insert into public.recurring_seder_exceptions (series_id, local_date, kind)
    values (p_series, p_local_date, 'skip')
    on conflict (series_id, local_date) do update set kind = 'skip', moved_start_at = null;
  else
    -- A moved seder must be in the future and within four days of its week's date.
    if p_moved is null or p_moved <= now()
       or abs(extract(epoch from (p_moved - p_local_date::timestamp at time zone s.zone))) > 4 * 86400 then
      raise exception 'invalid_move' using errcode = '22023';
    end if;
    insert into public.recurring_seder_exceptions (series_id, local_date, kind, moved_start_at)
    values (p_series, p_local_date, 'move', p_moved)
    on conflict (series_id, local_date) do update set kind = 'move', moved_start_at = p_moved;
  end if;
  update public.recurring_sedarim set updated_at = now() where id = p_series;
end;
$$;

-- Pause until a date (the seder resumes on the first matching day on/after it);
-- a null date resumes now.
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
  select * into s from public.recurring_sedarim where id = p_series and ends_on is null for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform private.seder_guard(s.connect_request_id);
  v_today := (now() at time zone s.zone)::date;
  if p_until is not null and (p_until <= v_today or p_until > v_today + 366) then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  update public.recurring_sedarim set paused_until = p_until, updated_at = now() where id = p_series;
end;
$$;

-- End the series (kept for history; a new one may then be created).
create or replace function public.recurring_seder_end(p_series uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.recurring_sedarim%rowtype;
begin
  select * into s from public.recurring_sedarim where id = p_series and ends_on is null for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform private.seder_guard(s.connect_request_id);
  update public.recurring_sedarim
     set ends_on = (now() at time zone s.zone)::date, updated_at = now()
   where id = p_series;
end;
$$;

revoke all on function public.recurring_seder_save(uuid, text, integer, time, integer, date) from public, anon;
revoke all on function public.recurring_seder_exception(uuid, date, text, timestamptz) from public, anon;
revoke all on function public.recurring_seder_pause(uuid, date) from public, anon;
revoke all on function public.recurring_seder_end(uuid) from public, anon;
grant execute on function public.recurring_seder_save(uuid, text, integer, time, integer, date) to authenticated;
grant execute on function public.recurring_seder_exception(uuid, date, text, timestamptz) to authenticated;
grant execute on function public.recurring_seder_pause(uuid, date) to authenticated;
grant execute on function public.recurring_seder_end(uuid) to authenticated;
