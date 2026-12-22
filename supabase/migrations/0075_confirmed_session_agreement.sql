-- 0075: a confirmed session changes only by agreement.
--
-- Defect (live since 0025). guard_study_session_update checked a change INTO
-- 'confirmed' and nothing after it, and never checked whose name an open
-- proposal carried. By calling the API directly, one member could:
--   * give a confirmed session another time, still marked confirmed;
--   * set a confirmed session back to 'proposed' under the OTHER member's name
--     with a new time, then confirm it;
--   * do the same to the other member's open proposal, or to one they had
--     withdrawn. That also reveals contact details nobody agreed to share.
--
-- 1. The rules, for any signed-in member, by any route:
--      confirmed -> the only change left is cancelling it. Time, note and
--                   proposer are what the two agreed to, and stay.
--      proposed  -> a new time or note must carry the name of whoever wrote it;
--                   confirming is for the other side and changes nothing else.
--      cancelled -> final. Suggest a new time instead.
--    Which connection, which session is being moved, and when the row was made
--    never change.
--
-- 2. Moving a confirmed session. A suggestion may name the confirmed session it
--    would replace (replaces_session_id). It is an ordinary proposal: the other
--    side can confirm it, counter it or turn it down. Until they confirm, the
--    original is untouched. Confirming cancels the original in the same
--    transaction, so there is never a moment with both, or with neither.
--    Cancelling the original outright also withdraws an open suggestion to
--    move it: calling a session off is never answered by moving it.
--
-- Recurring sedarim (0063) live in their own tables with their own functions
-- and are not touched. No existing row is changed.
--
-- Works with the site as deployed before this change: confirm, counter, turn
-- down, withdraw and suggest are all still allowed.
-- Preflight: none (new nullable column). Safe to re-run.
-- Rollback: docs/operations/rollbacks/0075-rollback.sql. It reopens the defect.
-- Test: supabase/tests/0075_session_agreement.sql, scripts/test-session-agreement-db.mjs
begin;
set local lock_timeout = '5s';

-- Cascade rather than set null: set null would be an UPDATE made while a member
-- unmatches, and the rule below would refuse it. An original is only ever
-- deleted together with its whole connection.
alter table public.study_sessions
  add column if not exists replaces_session_id uuid
    references public.study_sessions(id) on delete cascade;

-- One open suggestion per session, whichever side it comes from.
create unique index if not exists study_sessions_one_open_move
  on public.study_sessions (replaces_session_id)
  where status = 'proposed' and replaces_session_id is not null;
create index if not exists study_sessions_replaces_idx
  on public.study_sessions (replaces_session_id)
  where replaces_session_id is not null;

create or replace function public.guard_study_session_update()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  content_changed boolean :=
    new.scheduled_at is distinct from old.scheduled_at
    or new.note is distinct from old.note
    or new.proposed_by is distinct from old.proposed_by;
begin
  -- No signed-in user means the service role or the SQL editor, neither
  -- of which is a participant acting on their own behalf.
  if auth.uid() is null then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.connect_request_id is distinct from old.connect_request_id
     or new.replaces_session_id is distinct from old.replaces_session_id
     or new.created_at is distinct from old.created_at then
    raise exception 'A session cannot be moved to another match or re-dated'
      using errcode = '42501';
  end if;

  if old.status = 'cancelled' then
    if content_changed or new.status <> 'cancelled' then
      raise exception 'A cancelled session is final; suggest a new time'
        using errcode = '42501';
    end if;

  elsif old.status = 'confirmed' then
    if content_changed or new.status not in ('confirmed', 'cancelled') then
      raise exception 'A confirmed session can only be cancelled; suggest a new time to move it'
        using errcode = '42501';
    end if;

  elsif new.status = 'proposed' then
    -- Changing the terms makes you the proposer, and nobody else: a new time
    -- left under the other person's name is how a self-confirm would be
    -- dressed up as their suggestion.
    if content_changed and new.proposed_by is distinct from auth.uid() then
      raise exception 'A suggested time must carry the name of whoever suggested it'
        using errcode = '42501';
    end if;

  elsif new.status = 'confirmed' then
    if content_changed or old.proposed_by = auth.uid() then
      raise exception 'Only the other person can confirm a proposed time'
        using errcode = '42501';
    end if;

  elsif content_changed then
    raise exception 'Cancelling a session does not change what was suggested'
      using errcode = '42501';
  end if;

  return new;
end;
$$;
revoke all on function public.guard_study_session_update() from public, anon, authenticated;

-- A suggestion to move a session must point at a confirmed session of the same
-- connection that has not started yet. Runs with the member's own rights, so a
-- session they cannot see is simply not found.
create or replace function public.guard_study_session_move()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.replaces_session_id is null or auth.uid() is null then
    return new;
  end if;

  -- Answered here, before the locks below, so that this never waits on someone
  -- confirming the open suggestion while they wait on us.
  if exists (
    select 1 from public.study_sessions s
    where s.replaces_session_id = new.replaces_session_id and s.status = 'proposed'
  ) then
    raise exception 'There is already an open suggestion to move this session'
      using errcode = '23505';
  end if;

  -- The lock makes a cancellation happening right now finish first.
  perform 1 from public.study_sessions s
   where s.id = new.replaces_session_id
     and s.connect_request_id = new.connect_request_id
     and s.status = 'confirmed'
     and s.scheduled_at > now()
   for share;
  if not found then
    raise exception 'Only an upcoming confirmed session of this match can be moved'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_study_session_move() from public, anon, authenticated;

drop trigger if exists study_sessions_guard_move on public.study_sessions;
create trigger study_sessions_guard_move
  before insert on public.study_sessions
  for each row
  execute function public.guard_study_session_move();

-- What an agreement, or a cancellation, does to the other row of the pair.
-- Runs with the member's own rights: both writes are ones they may make.
create or replace function public.settle_study_session_move()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  original record;
begin
  if new.status = 'confirmed' and old.status = 'proposed'
     and new.replaces_session_id is not null then
    select s.status, s.scheduled_at into original
      from public.study_sessions s
     where s.id = new.replaces_session_id
       for update;
    if not found or original.status <> 'confirmed' then
      raise exception 'The session this would move is no longer confirmed'
        using errcode = 'P0001';
    end if;
    -- One that has already begun is history and stays as it was.
    if original.scheduled_at > now() then
      update public.study_sessions set status = 'cancelled'
       where id = new.replaces_session_id;
    end if;

  elsif new.status = 'cancelled' and old.status = 'confirmed' then
    -- Skip locked: a suggestion being confirmed at this moment is waiting for
    -- this very row, and will be refused above once this commits. Waiting for
    -- it here would be a deadlock.
    update public.study_sessions set status = 'cancelled'
     where id in (
       select s.id from public.study_sessions s
        where s.replaces_session_id = new.id and s.status = 'proposed'
          for update skip locked);
  end if;
  return null;
end;
$$;
revoke all on function public.settle_study_session_move() from public, anon, authenticated;

drop trigger if exists study_sessions_settle_move on public.study_sessions;
create trigger study_sessions_settle_move
  after update of status on public.study_sessions
  for each row
  execute function public.settle_study_session_move();

commit;
