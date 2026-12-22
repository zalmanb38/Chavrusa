-- 0075 (PROVISIONAL, central order set 2026-12-22: 0075 this fix, 0076 Learning program selection, 0077 notifications V2; re-check main, open PRs and the production ledger before use).
-- Confirmed sessions cannot be moved without the other member's agreement.
--
-- Problem (found in the CL-CONNECTION-02 security review): guard_study_session_update (0025)
-- polices changes INTO 'confirmed' but not changes to a session that is ALREADY confirmed. The
-- member who did not propose the time could rewrite scheduled_at of a confirmed session through
-- the API; it stayed 'confirmed' and the other member was neither asked nor told.
--
-- New rules (apply to signed-in callers; the service role and SQL editor are unchanged):
--  1. A confirmed row is frozen: scheduled_at, proposed_by and connect_request_id cannot change,
--     and it can never go back to 'proposed' (that path overwrote the agreement).
--  2. The only change to a confirmed row is explicit cancellation: status -> 'cancelled'.
--  3. Changing a confirmed time is a NEW proposal that points at the original
--     (replaces_session_id). The original stays confirmed while the proposal is open.
--     If the other member declines (cancels) the proposal, nothing happens to the original.
--     If they confirm it, the original is cancelled in the same statement.
--  4. One open replacement per original (partial unique index); cancelling the original
--     cancels its open replacement.
-- Preflight: none (additive column; existing rows have replaces_session_id null).
-- Rollback: see the end of this file.

alter table public.study_sessions
  add column if not exists replaces_session_id uuid references public.study_sessions(id) on delete set null;

create unique index if not exists study_sessions_one_open_replacement
  on public.study_sessions (replaces_session_id)
  where replaces_session_id is not null and status = 'proposed';

-- Insert rule for a replacement: it must point at a CONFIRMED session of the same connection.
create or replace function public.guard_study_session_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.replaces_session_id is null or auth.uid() is null then
    return new;
  end if;
  if not exists (
    select 1 from public.study_sessions o
    where o.id = new.replaces_session_id
      and o.status = 'confirmed'
      and o.connect_request_id = new.connect_request_id
  ) then
    raise exception 'A change can only replace a confirmed session of the same match'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_study_session_insert() from public, anon, authenticated;

drop trigger if exists study_sessions_guard_insert on public.study_sessions;
create trigger study_sessions_guard_insert
  before insert on public.study_sessions
  for each row execute function public.guard_study_session_insert();

create or replace function public.guard_study_session_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.connect_request_id is distinct from old.connect_request_id then
    raise exception 'A session cannot be moved to another match'
      using errcode = '42501';
  end if;

  if new.replaces_session_id is distinct from old.replaces_session_id then
    raise exception 'What a proposal replaces cannot be changed'
      using errcode = '42501';
  end if;

  -- A confirmed session is an agreement between two people: frozen apart from cancelling it.
  if old.status = 'confirmed' then
    if new.status not in ('confirmed', 'cancelled')
       or new.scheduled_at is distinct from old.scheduled_at
       or new.proposed_by is distinct from old.proposed_by then
      raise exception 'A confirmed session cannot be changed; propose a new time instead'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.proposed_by is distinct from old.proposed_by
     and (new.proposed_by <> auth.uid() or new.status <> 'proposed') then
    raise exception 'Only your own counter-proposal can change who proposed'
      using errcode = '42501';
  end if;

  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    if old.status <> 'proposed'
       or old.proposed_by = auth.uid()
       or new.proposed_by is distinct from old.proposed_by
       or new.scheduled_at is distinct from old.scheduled_at then
      raise exception 'Only the other person can confirm a proposed time'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function public.guard_study_session_update() from public, anon, authenticated;

-- After a row changes: confirming a replacement cancels the original; cancelling an original
-- cancels its open replacement. Runs as the caller, so it can only do what the caller may do.
create or replace function public.apply_session_replacement()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed'
     and new.replaces_session_id is not null then
    update public.study_sessions
       set status = 'cancelled'
     where id = new.replaces_session_id and status = 'confirmed';
  elsif new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.study_sessions
       set status = 'cancelled'
     where replaces_session_id = new.id and status = 'proposed';
  end if;
  return null;
end;
$$;
revoke all on function public.apply_session_replacement() from public, anon, authenticated;

drop trigger if exists study_sessions_apply_replacement on public.study_sessions;
create trigger study_sessions_apply_replacement
  after update of status on public.study_sessions
  for each row execute function public.apply_session_replacement();

-- ROLLBACK (restores 0025 behaviour exactly; no data is lost, the new column is just dropped):
--   drop trigger if exists study_sessions_apply_replacement on public.study_sessions;
--   drop trigger if exists study_sessions_guard_insert on public.study_sessions;
--   drop function if exists public.apply_session_replacement();
--   drop function if exists public.guard_study_session_insert();
--   drop index if exists public.study_sessions_one_open_replacement;
--   alter table public.study_sessions drop column if exists replaces_session_id;
--   then re-run the guard_study_session_update() definition from 0025_consent_and_report_trail.sql.
