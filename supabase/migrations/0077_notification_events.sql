-- 0077: in-app notification events (Notification Center V2). NOT APPLIED; needs Zalman's explicit approval.
-- Order: 0075 confirmed-session agreement (PR #191), 0076 Learning program choices (PR #186), then this file.
-- Requires 0075 (study_sessions.replaces_session_id). Inert on its own: nothing sends email or text, and the site
-- reads this table only after it exists. A decline of a connect request writes NOTHING (silent-decline policy).
-- In-app notification events: genuine state transitions, written by triggers, read by the recipient only.
-- Preflight: none (new objects). Re-runnable. Rollback at the end.

create table if not exists public.notification_events (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,     -- who is told
  connection_id uuid not null references public.connect_requests(id) on delete cascade, -- unmatch/block/leave removes it
  subject_id    uuid not null,        -- the request, session or series the event is about (no FK: ids only, no names)
  kind          text not null check (kind in ('request_accepted','session_confirmed','session_rescheduled','session_cancelled',
                                               'series_saved','series_changed','series_paused','series_resumed','series_ended',
                                               'series_skipped','series_moved','series_week_restored')),
  detail_at     timestamptz,          -- the session's time (session events), so the text can say WHICH session
  detail_date   date,                 -- the week's date (seder week events), so the text can say WHICH week
  occurred_at   timestamptz not null default now(),
  read_at       timestamptz
);
-- At most ONE unread row per subject per person: repeated changes update it instead of flooding.
create unique index if not exists notification_events_one_unread_per_subject
  on public.notification_events (user_id, subject_id) where read_at is null;
create index if not exists notification_events_user_recent on public.notification_events (user_id, occurred_at desc);
create index if not exists notification_events_connection on public.notification_events (connection_id);  -- cascades delete through it

alter table public.notification_events enable row level security;
revoke all on public.notification_events from public, anon, authenticated;
grant select on public.notification_events to authenticated;
grant all on public.notification_events to service_role;
drop policy if exists "Members read their own notification events" on public.notification_events;
create policy "Members read their own notification events" on public.notification_events
  for select to authenticated using (user_id = (select auth.uid()));
-- No insert/update/delete policy and no grant: only the trigger functions and the read function below write.

-- Writes one event to the OTHER participant of a connection. The actor is the signed-in caller (auth.uid());
-- no login (admin tools, service role, cron) writes nothing, so an admin change is never credited to a member.
-- It never raises: a failure here must not stop anyone accepting, confirming or cancelling.
create or replace function private.notify_other(p_connection uuid, p_subject uuid, p_kind text,
                                                 p_detail_at timestamptz default null, p_detail_date date default null)
returns void language plpgsql security definer set search_path = public, private as $$
declare actor uuid := auth.uid(); other uuid;
begin
  if actor is null then return; end if;
  select case when requester_id = actor then recipient_id when recipient_id = actor then requester_id end
    into other from public.connect_requests where id = p_connection and status = 'accepted';
  if other is null then return; end if;
  -- Acting on a subject clears the actor's own unread notice about it (e.g. restoring a week the other member skipped).
  delete from public.notification_events where user_id = actor and subject_id = p_subject and read_at is null;
  insert into public.notification_events(user_id, connection_id, subject_id, kind, detail_at, detail_date)
  values (other, p_connection, p_subject, p_kind, p_detail_at, p_detail_date)
  on conflict (user_id, subject_id) where read_at is null
  -- A repeat gets a NEW id: "Mark all" sends the ids that were on screen, so a change that arrived after the
  -- page loaded can never be marked read by an id the member already saw (review finding C1).
  do update set id = gen_random_uuid(), kind = excluded.kind, detail_at = excluded.detail_at,
                detail_date = excluded.detail_date, occurred_at = now();
exception when others then
  raise warning 'notification event not written: %', sqlstate;
end $$;
revoke all on function private.notify_other(uuid, uuid, text, timestamptz, date) from public, anon, authenticated;

-- Request accepted -> tell the requester. A DECLINE writes nothing (silent-decline policy).
create or replace function public.ev_request_accepted() returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    perform private.notify_other(new.id, new.id, 'request_accepted');
  end if;
  return null;
end $$;
revoke all on function public.ev_request_accepted() from public, anon, authenticated;
drop trigger if exists ev_request_accepted on public.connect_requests;
create trigger ev_request_accepted after update of status on public.connect_requests
  for each row execute function public.ev_request_accepted();

-- Sessions: real transitions only. A proposal or counter-proposal is NOT an event (it is "Needs your attention").
--  confirmed (not a replacement)        -> session_confirmed to the proposer
--  confirmed replacement of an original -> session_rescheduled (one event; the original's cancel below is suppressed)
--  CONFIRMED session cancelled          -> session_cancelled. Withdrawing or declining a mere PROPOSAL writes nothing.
create or replace function public.ev_session_transition() returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    perform private.notify_other(new.connect_request_id, coalesce(new.replaces_session_id, new.id),
      case when new.replaces_session_id is null then 'session_confirmed' else 'session_rescheduled' end, new.scheduled_at);
  elsif new.status = 'cancelled' and old.status = 'confirmed' then
    -- Cancelled because a replacement was just confirmed: that is a reschedule, already reported.
    if not exists (select 1 from public.study_sessions r where r.replaces_session_id = new.id and r.status = 'confirmed') then
      perform private.notify_other(new.connect_request_id, new.id, 'session_cancelled', new.scheduled_at);
    end if;
  end if;
  return null;
end $$;
revoke all on function public.ev_session_transition() from public, anon, authenticated;
drop trigger if exists ev_session_transition on public.study_sessions;
create trigger ev_session_transition after update of status on public.study_sessions
  for each row execute function public.ev_session_transition();

-- Recurring sedarim (0063): the save/pause/end functions and exceptions write these tables as the caller.
create or replace function public.ev_series_change() returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify_other(new.connect_request_id, new.id, 'series_saved');
  elsif new.ends_on is not null and old.ends_on is null then
    perform private.notify_other(new.connect_request_id, new.id, 'series_ended');
  elsif new.paused_until is distinct from old.paused_until and new.paused_until is not null
        and (old.paused_until is null or new.paused_until > old.paused_until) then
    perform private.notify_other(new.connect_request_id, new.id, 'series_paused');
  elsif new.paused_until is distinct from old.paused_until
        and (new.paused_until is null or new.paused_until < old.paused_until) then
    perform private.notify_other(new.connect_request_id, new.id, 'series_resumed');   -- resumed early or pause shortened
  elsif (new.weekday, new.start_local, new.minutes, new.zone, new.starts_on)
        is distinct from (old.weekday, old.start_local, old.minutes, old.zone, old.starts_on) then
    perform private.notify_other(new.connect_request_id, new.id, 'series_changed');
  end if;   -- touching updated_at or unrelated columns writes nothing
  return null;
end $$;
revoke all on function public.ev_series_change() from public, anon, authenticated;
drop trigger if exists ev_series_change on public.recurring_sedarim;
create trigger ev_series_change after insert or update on public.recurring_sedarim
  for each row execute function public.ev_series_change();

-- Week-level changes (skip, move, change, clear). One unread row per series AND week (subject = hash of both),
-- so a second change to a DIFFERENT week no longer replaces the first (finding C2).
create or replace function public.ev_series_exception() returns trigger language plpgsql security definer set search_path = public, private as $$
declare conn uuid; sid uuid; d date; k text; subj uuid; resaved boolean;
begin
  sid := case when tg_op = 'DELETE' then old.series_id else new.series_id end;
  d   := case when tg_op = 'DELETE' then old.local_date else new.local_date end;
  select connect_request_id into conn from public.recurring_sedarim where id = sid;
  if conn is null then return null; end if;                       -- the series itself is going away (cascade)
  if tg_op = 'DELETE' then
    -- Re-saving the whole series (0063 recurring_seder_save) updates the series row and then bulk-deletes its
    -- exceptions in the same transaction: that is not "restored a week", and the save already writes series_saved.
    select updated_at = now() into resaved from public.recurring_sedarim where id = sid;
    if coalesce(resaved, false) then
      begin  -- the week's change no longer exists: drop its unread notice, and make sure the save itself is reported
        delete from public.notification_events where read_at is null and connection_id = conn
          and subject_id = md5(sid::text || ':' || d::text)::uuid;
      exception when others then raise warning 'notification event not cleared: %', sqlstate; end;
      perform private.notify_other(conn, sid, 'series_changed');   -- also covers "same schedule saved again" (week is back on)
      return null;
    end if;
    k := 'series_week_restored';
  elsif tg_op = 'UPDATE' and old.kind = new.kind and old.moved_start_at is not distinct from new.moved_start_at then
    return null;                                                  -- nothing about the week changed
  else
    k := case new.kind when 'skip' then 'series_skipped' else 'series_moved' end;
  end if;
  subj := md5(sid::text || ':' || d::text)::uuid;
  perform private.notify_other(conn, subj, k, case when tg_op <> 'DELETE' then new.moved_start_at end, d);
  return null;
end $$;
revoke all on function public.ev_series_exception() from public, anon, authenticated;
drop trigger if exists ev_series_exception on public.recurring_seder_exceptions;
create trigger ev_series_exception after insert or update or delete on public.recurring_seder_exceptions
  for each row execute function public.ev_series_exception();

-- Explicit read controls. Marks ONLY the ids the page displayed, and only the caller's own: an event that
-- arrived after the page loaded is not on the list, so "Mark all as read" can never mark something unseen.
create or replace function public.mark_notification_events_read(p_ids uuid[])
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if auth.uid() is null then return 0; end if;
  if coalesce(array_length(p_ids, 1), 0) > 200 then
    raise exception 'too many ids' using errcode = '22023';
  end if;
  update public.notification_events set read_at = now()
   where id = any(p_ids) and user_id = auth.uid() and read_at is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.mark_notification_events_read(uuid[]) from public, anon;
grant execute on function public.mark_notification_events_read(uuid[]) to authenticated;

-- Retention: the page shows 14 days; rows older than 30 days are deleted by this function. It deletes nothing
-- until something CALLS it: see the retention proposal in the spec (pg_cron, verified through cron.job_run_details).
create or replace function public.purge_notification_events(p_older interval default interval '30 days')
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.notification_events where occurred_at < now() - p_older;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_notification_events(interval) from public, anon, authenticated;
grant execute on function public.purge_notification_events(interval) to service_role;

-- ROLLBACK:
--   drop trigger ev_series_exception on public.recurring_seder_exceptions; drop trigger ev_series_change on public.recurring_sedarim;
--   drop trigger ev_session_transition on public.study_sessions; drop trigger ev_request_accepted on public.connect_requests;
--   drop function public.ev_series_exception(), public.ev_series_change(), public.ev_session_transition(), public.ev_request_accepted(),
--     public.mark_notification_events_read(uuid[]), public.purge_notification_events(interval), private.notify_other(uuid,uuid,text,timestamptz,date);
--   drop table public.notification_events;
