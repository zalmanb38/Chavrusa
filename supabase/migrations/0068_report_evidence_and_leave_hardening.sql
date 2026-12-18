-- Migration 0068. NOT APPLIED. Recheck the number against main and open PRs immediately before applying.
-- Follows 0066 (session history) and 0067 (safety-record retention), both already applied.
--
-- 1. Simultaneous deletion. 0066 copies a line into the REMAINING member's history. If the
--    remaining member is removed by the same statement (for example one DELETE that removes
--    both members of a connection), the line points at a profile that is already gone and the
--    foreign key rejects it, which would block the deletion. The copy is now skipped for a
--    member who no longer exists. (Someone deleted later in the same statement still gets the
--    line, and the foreign key then removes it again with their own account.)
--
-- 2. Reported conversation evidence. Today the messages of a reported thread are deleted when
--    the thread or either member goes, so a report can survive (0067) with nothing to review.
--    Just before a thread or a member is deleted, the messages of any thread that a report
--    names are copied into public.report_evidence, attached to that report:
--      * only the text, the time and a role label (reporter / reported / other); NO member id
--        and no name, so it holds no more personal information than the message itself;
--      * at most the 200 most recent messages per report;
--      * readable only by admins (row policy), writable by nobody but the service role;
--      * deleted together with its report by the retention purge (foreign key cascade), and
--        never purged while the report has retention_hold = true or is still open.
--
-- 3. Purge hardening. The purge now also counts and removes evidence (via the report), refuses
--    to delete an unexpectedly large batch in one run, and records every run in
--    public.retention_purge_log (service role only). Still a dry run by default; still
--    scheduled by nothing.
begin;
set local lock_timeout = '5s';

-- ── 1. simultaneous deletion ─────────────────────────────────────────────
create or replace function private.keep_session_history_on_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.session_history (member_id, kind, starts_at)
  select other.id, 'session', ss.scheduled_at
  from public.connect_requests cr
  join public.study_sessions ss on ss.connect_request_id = cr.id
  join public.profiles other
    on other.id = case when cr.requester_id = old.id then cr.recipient_id else cr.requester_id end
  where cr.status = 'accepted'
    and (cr.requester_id = old.id or cr.recipient_id = old.id)
    and ss.status = 'confirmed'
    and ss.scheduled_at < now();

  insert into public.session_history (member_id, kind, starts_at, ended_at)
  select other.id, 'recurring',
         (rs.starts_on::timestamp at time zone rs.zone),
         coalesce((rs.ends_on::timestamp at time zone rs.zone), now())
  from public.connect_requests cr
  join public.recurring_sedarim rs on rs.connect_request_id = cr.id
  join public.profiles other
    on other.id = case when cr.requester_id = old.id then cr.recipient_id else cr.requester_id end
  where cr.status = 'accepted'
    and (cr.requester_id = old.id or cr.recipient_id = old.id)
    and rs.starts_on <= current_date;

  return old;
end;
$$;

-- ── 2. reported conversation evidence ────────────────────────────────────
create table if not exists public.report_evidence (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references public.reports(id) on delete cascade,
  message_id  uuid not null,
  sender_role text not null check (sender_role in ('reporter', 'reported', 'other')),
  body        text not null,
  sent_at     timestamptz not null,
  kept_at     timestamptz not null default now(),
  unique (report_id, message_id)
);
create index if not exists report_evidence_report_idx
  on public.report_evidence (report_id, sent_at);

alter table public.report_evidence enable row level security;
create policy "Admins read report evidence"
  on public.report_evidence for select to authenticated
  using (public.is_admin());
revoke all on public.report_evidence from public, anon, authenticated;
grant select on public.report_evidence to authenticated;
grant select, insert, update, delete on public.report_evidence to service_role;

create or replace function private.snapshot_report_thread(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.report_evidence (report_id, message_id, sender_role, body, sent_at)
  select r.id, m.id,
         case when m.sender_id = r.reporter_id then 'reporter'
              when m.sender_id = r.reported_id then 'reported'
              else 'other' end,
         m.body, m.created_at
  from public.reports r
  cross join lateral (
    select id, sender_id, body, created_at
    from public.messages
    where connect_request_id = p_request
    order by created_at desc
    limit 200
  ) m
  where r.connect_request_id = p_request
  on conflict (report_id, message_id) do nothing;
end;
$$;
revoke all on function private.snapshot_report_thread(uuid) from public, anon, authenticated;

-- A thread is being deleted (unmatch, or either member leaving cascades to it).
create or replace function private.keep_report_evidence_on_thread_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.snapshot_report_thread(old.id);
  return old;
end;
$$;
revoke all on function private.keep_report_evidence_on_thread_delete() from public, anon, authenticated;
drop trigger if exists keep_report_evidence_before_thread_delete on public.connect_requests;
create trigger keep_report_evidence_before_thread_delete
  before delete on public.connect_requests
  for each row execute function private.keep_report_evidence_on_thread_delete();

-- A member is being deleted: copy BEFORE the cascades start, because deleting the member's own
-- messages can run before the thread itself is deleted.
create or replace function private.keep_report_evidence_on_member_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare t uuid;
begin
  for t in
    select distinct connect_request_id from public.reports
     where connect_request_id is not null
       and (reporter_id = old.id or reported_id = old.id)
  loop
    perform private.snapshot_report_thread(t);
  end loop;
  return old;
end;
$$;
revoke all on function private.keep_report_evidence_on_member_leave() from public, anon, authenticated;
drop trigger if exists keep_report_evidence_before_profile_delete on public.profiles;
create trigger keep_report_evidence_before_profile_delete
  before delete on public.profiles
  for each row execute function private.keep_report_evidence_on_member_leave();

-- ── 3. purge hardening ───────────────────────────────────────────────────
create table if not exists public.retention_purge_log (
  id               uuid primary key default gen_random_uuid(),
  ran_at           timestamptz not null default now(),
  dry_run          boolean not null,
  reports          bigint not null,
  contact_messages bigint not null,
  evidence_rows    bigint not null
);
alter table public.retention_purge_log enable row level security;
revoke all on public.retention_purge_log from public, anon, authenticated;
grant select, insert on public.retention_purge_log to service_role;

create or replace function public.purge_expired_safety_records(p_dry_run boolean default true)
returns table (kind text, affected bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare r bigint; c bigint; e bigint;
begin
  select count(*) into r from public.reports
   where status = 'dismissed' and not retention_hold
     and coalesce(reviewed_at, created_at) < now() - interval '90 days';
  select count(*) into c from public.contact_messages
   where handled and not retention_hold
     and handled_at < now() - interval '90 days';
  select count(*) into e from public.report_evidence ev
   join public.reports rp on rp.id = ev.report_id
   where rp.status = 'dismissed' and not rp.retention_hold
     and coalesce(rp.reviewed_at, rp.created_at) < now() - interval '90 days';

  if not p_dry_run then
    -- A real run that would remove an unusually large batch stops instead of deleting.
    if r > 100 or c > 500 then
      raise exception 'purge_over_limit: % reports, % contact messages', r, c using errcode = 'P0001';
    end if;
    delete from public.reports
     where status = 'dismissed' and not retention_hold
       and coalesce(reviewed_at, created_at) < now() - interval '90 days';
    delete from public.contact_messages
     where handled and not retention_hold
       and handled_at < now() - interval '90 days';
  end if;

  insert into public.retention_purge_log (dry_run, reports, contact_messages, evidence_rows)
  values (p_dry_run, r, c, e);

  return query values ('reports'::text, r), ('contact_messages'::text, c), ('report_evidence'::text, e);
end;
$$;
revoke all on function public.purge_expired_safety_records(boolean) from public, anon, authenticated;
grant execute on function public.purge_expired_safety_records(boolean) to service_role;

commit;
