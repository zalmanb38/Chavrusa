-- Migration 0067. NOT APPLIED. Recheck the number against main and open PRs immediately before applying.
-- Source: ACCOUNT-PRIVACY-01 follow-up. Implements Zalman's proposed policy (2026-12-17):
--   safety reports and contact-form messages are kept for 90 days after resolution, with
--   exceptions for ongoing investigations and required retention, and as little personal
--   information as possible is retained.
--
-- What it does
--  * Reports: today a report is DELETED when the reporter or the reported member deletes
--    their account (FK cascade). Instead the report now survives, with both member ids set
--    to null and only a display-name snapshot kept, until it has been resolved (dismissed)
--    for 90 days. OPEN reports are never purged (ongoing investigation).
--  * Contact messages: the sender's name and email are blanked when the sender's account is
--    deleted (immediately if the message is already handled, otherwise when it is handled,
--    so an unanswered message can still be replied to). A handled message is purged 90 days
--    after it was handled.
--  * Exception for required retention: `retention_hold` on both tables. Anything with
--    retention_hold = true is never purged. Set it with the service role / SQL.
--  * public.purge_expired_safety_records(p_dry_run) does the purge. It DEFAULTS TO A DRY
--    RUN (counts only) and nothing schedules it. Existing already-handled contact messages
--    get handled_at = now() at migration time, so the 90 days start from the migration, not
--    from a guess about the past; already-dismissed reports use their own reviewed_at.
begin;
set local lock_timeout = '5s';

-- ── reports ──────────────────────────────────────────────────────────────
alter table public.reports
  add column if not exists reporter_label text not null default '',
  add column if not exists reported_label text not null default '',
  add column if not exists retention_hold boolean not null default false;

alter table public.reports alter column reporter_id drop not null;
alter table public.reports alter column reported_id drop not null;

alter table public.reports
  drop constraint reports_reporter_id_fkey,
  drop constraint reports_reported_id_fkey,
  add constraint reports_reporter_id_fkey
    foreign key (reporter_id) references public.profiles(id) on delete set null,
  add constraint reports_reported_id_fkey
    foreign key (reported_id) references public.profiles(id) on delete set null;

-- The review guard must let the two member ids become null (the member left) and nothing
-- else about who/why/when change; everything else it enforced is unchanged.
create or replace function public.reports_protect_review()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.reporter_id is distinct from old.reporter_id
     or new.reported_id is distinct from old.reported_id
     or new.reason is distinct from old.reason
     or new.created_at is distinct from old.created_at
     or new.connect_request_id is distinct from old.connect_request_id then
    -- Permitted: the thread went (connect_request_id -> null) and/or a member left
    -- (reporter_id / reported_id -> null). Never any other change.
    if not (
      (new.connect_request_id is not distinct from old.connect_request_id
         or (new.connect_request_id is null and old.connect_request_id is not null))
      and (new.reporter_id is not distinct from old.reporter_id
         or (new.reporter_id is null and old.reporter_id is not null))
      and (new.reported_id is not distinct from old.reported_id
         or (new.reported_id is null and old.reported_id is not null))
      and new.reason = old.reason and new.created_at = old.created_at
    ) then
      raise exception 'report_immutable' using errcode = '42501';
    end if;
  end if;
  if new.status is distinct from old.status
     and coalesce(current_setting('app.report_review', true), '') <> 'on' then
    raise exception 'report_status_via_function_only' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ── contact_messages ─────────────────────────────────────────────────────
alter table public.contact_messages
  add column if not exists handled_at timestamptz,
  add column if not exists former_member boolean not null default false,
  add column if not exists retention_hold boolean not null default false;

update public.contact_messages set handled_at = now() where handled and handled_at is null;

create or replace function private.contact_message_handled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.handled and not old.handled then
    new.handled_at := coalesce(new.handled_at, now());
  elsif not new.handled and old.handled then
    new.handled_at := null;          -- reopened: the 90 days start again when it is next handled
  end if;
  -- A former member's name and email are blanked as soon as there is nothing left to answer.
  if new.handled and new.former_member then
    new.name := '';
    new.email := '';
  end if;
  return new;
end;
$$;
revoke all on function private.contact_message_handled() from public, anon, authenticated;
drop trigger if exists contact_message_handled on public.contact_messages;
create trigger contact_message_handled
  before update of handled on public.contact_messages
  for each row execute function private.contact_message_handled();

-- ── when a member is deleted ─────────────────────────────────────────────
create or replace function private.minimise_on_member_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reports set reported_label = old.name where reported_id = old.id;
  update public.reports set reporter_label = old.name where reporter_id = old.id;

  update public.contact_messages
     set former_member = true,
         name  = case when handled then '' else name end,
         email = case when handled then '' else email end
   where user_id = old.id;
  return old;
end;
$$;
revoke all on function private.minimise_on_member_leave() from public, anon, authenticated;
drop trigger if exists minimise_before_profile_delete on public.profiles;
create trigger minimise_before_profile_delete
  before delete on public.profiles
  for each row execute function private.minimise_on_member_leave();

-- ── the purge (dry run by default, scheduled by nothing) ─────────────────
create or replace function public.purge_expired_safety_records(p_dry_run boolean default true)
returns table (kind text, affected bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare r bigint; c bigint;
begin
  if p_dry_run then
    select count(*) into r from public.reports
     where status = 'dismissed' and not retention_hold
       and coalesce(reviewed_at, created_at) < now() - interval '90 days';
    select count(*) into c from public.contact_messages
     where handled and not retention_hold
       and handled_at < now() - interval '90 days';
  else
    with d as (delete from public.reports
      where status = 'dismissed' and not retention_hold
        and coalesce(reviewed_at, created_at) < now() - interval '90 days' returning 1)
    select count(*) into r from d;
    with d as (delete from public.contact_messages
      where handled and not retention_hold
        and handled_at < now() - interval '90 days' returning 1)
    select count(*) into c from d;
  end if;
  return query values ('reports'::text, r), ('contact_messages'::text, c);
end;
$$;
revoke all on function public.purge_expired_safety_records(boolean) from public, anon, authenticated;
grant execute on function public.purge_expired_safety_records(boolean) to service_role;

commit;
