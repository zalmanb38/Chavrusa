-- Migration 0066. NOT APPLIED. Recheck the number against main and open PRs immediately before applying.
-- Source: ACCOUNT-PRIVACY-01 follow-up, "appointment-history preservation".
--
-- Problem: when a member's account is deleted, the shared connection cascades away and
-- takes every study session and recurring seder with it, so the REMAINING member also
-- loses the record that they learned together. Nothing in the policy requires erasing
-- the other member's own history.
--
-- Fix, with the least personal data possible: just before a profile is deleted, copy
-- one anonymous line per CONFIRMED PAST session (and one per recurring series) into the
-- remaining member's own history. A line holds the remaining member's id and the time(s),
-- and nothing else: no name, no id of the member who left, no note, no subject, no
-- contact details, no messages. It belongs to the remaining member and is deleted with
-- that member's own account. Future, proposed and cancelled sessions are not kept.
begin;
set local lock_timeout = '5s';

create table if not exists public.session_history (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('session', 'recurring')),
  starts_at  timestamptz not null,
  ended_at   timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists session_history_member_idx
  on public.session_history (member_id, starts_at desc);

alter table public.session_history enable row level security;
create policy "Members read their own session history"
  on public.session_history for select to authenticated
  using (member_id = (select auth.uid()));
revoke all on public.session_history from public, anon, authenticated;
grant select on public.session_history to authenticated;
grant select, insert, update, delete on public.session_history to service_role;

create or replace function private.keep_session_history_on_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.session_history (member_id, kind, starts_at)
  select case when cr.requester_id = old.id then cr.recipient_id else cr.requester_id end,
         'session', ss.scheduled_at
  from public.connect_requests cr
  join public.study_sessions ss on ss.connect_request_id = cr.id
  where cr.status = 'accepted'
    and (cr.requester_id = old.id or cr.recipient_id = old.id)
    and ss.status = 'confirmed'
    and ss.scheduled_at < now();

  insert into public.session_history (member_id, kind, starts_at, ended_at)
  select case when cr.requester_id = old.id then cr.recipient_id else cr.requester_id end,
         'recurring',
         (rs.starts_on::timestamp at time zone rs.zone),
         coalesce((rs.ends_on::timestamp at time zone rs.zone), now())
  from public.connect_requests cr
  join public.recurring_sedarim rs on rs.connect_request_id = cr.id
  where cr.status = 'accepted'
    and (cr.requester_id = old.id or cr.recipient_id = old.id)
    and rs.starts_on <= current_date;

  return old;
end;
$$;
revoke all on function private.keep_session_history_on_leave() from public, anon, authenticated;

drop trigger if exists keep_session_history_before_profile_delete on public.profiles;
create trigger keep_session_history_before_profile_delete
  before delete on public.profiles
  for each row execute function private.keep_session_history_on_leave();

commit;
-- NOT included: showing this history in the app (needs a small screen and copy), and
-- keeping history when a participant simply ends a match (unmatch); both are separate
-- decisions.
