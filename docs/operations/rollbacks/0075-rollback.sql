-- ROLLBACK for migration 0075 (a confirmed session changes only by agreement).
--
-- WARNING: this puts the defect back. One member can again move a confirmed session, or confirm a time in the
-- other member's name, by calling the API directly. Use it only if 0075 itself breaks scheduling, and prefer
-- fixing forward.
--
-- What it does to data: no session is deleted and no status changes. The link between a suggestion and the session
-- it would move is lost, so an open suggestion becomes an ordinary one: confirming it no longer cancels the original,
-- and the two people would cancel the original themselves. To keep a record of the links, first save the result of:
--   select id, replaces_session_id, status from public.study_sessions where replaces_session_id is not null;
--
-- The site keeps working: it offers to move a confirmed session only when the column exists, and hides that
-- button once it is gone. No code change or deployment is needed. Run under the usual pre-migration backup.
begin;
set local lock_timeout = '5s';

drop trigger if exists study_sessions_settle_move on public.study_sessions;
drop trigger if exists study_sessions_guard_move on public.study_sessions;
drop function if exists public.settle_study_session_move();
drop function if exists public.guard_study_session_move();
drop index if exists public.study_sessions_one_open_move;
drop index if exists public.study_sessions_replaces_idx;

-- The function exactly as 0025 left it.
create or replace function public.guard_study_session_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- No signed-in user means the service role or the SQL editor, neither
  -- of which is a participant acting on their own behalf.
  if auth.uid() is null then
    return new;
  end if;

  if new.connect_request_id is distinct from old.connect_request_id then
    raise exception 'A session cannot be moved to another match'
      using errcode = '42501';
  end if;

  -- Proposing a different time makes you the proposer, and nobody else:
  -- naming the other person as proposer is how a self-confirm would be
  -- dressed up as theirs.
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

alter table public.study_sessions drop column if exists replaces_session_id;

commit;
-- Then remove the history row, so 0075 can be applied again later:
--   delete from supabase_migrations.schema_migrations where name = '0075_confirmed_session_agreement';
