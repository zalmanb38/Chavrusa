-- PROPOSED, NOT APPLIED. Number is provisional; do not reserve it.
-- Depends on 0055 (report column restrictions). Review only.
--
-- Owner policy (2026-12-17): admin access to reported conversations is limited
-- to open reports; dismissed reports no longer open a private thread; moderation
-- records are kept; reopening is controlled and audited; enforced in the database.
--
-- WHAT PRODUCTION ALREADY DOES (read-only catalog check, 2026-12-17)
--   * messages policy "Admins can read reported threads" already requires
--     `r.status = 'open'` (added by 0025). Dismissal therefore already ends an
--     admin's access to the message text. An earlier note of mine said the
--     access never ended; that was wrong for messages and is corrected here.
--   * Dismissal is `admin_dismiss_report(uuid)`, SECURITY DEFINER, open ->
--     dismissed only, stamping reviewed_by/reviewed_at.
--   * Records are kept: nothing deletes reports.
--   * connect_requests has an unconditional admin SELECT ("Admins can view all
--     connect requests"): request metadata (who, status, subjects), never
--     message text. Narrowing it is a separate owner decision, not done here.
--   * There is no reopen path at all today.
--
-- WHAT THIS ADDS
--   1. A BEFORE UPDATE guard on reports so the facts of a report can never be
--      rewritten by any role except the two definer functions: reporter,
--      reported person, reason, created_at and the thread are immutable; status
--      may only move open -> dismissed (admin_dismiss_report) or
--      dismissed -> open (admin_reopen_report); the guard keys on a
--      transaction-local flag set only inside those functions.
--   2. admin_reopen_report(report_id, reason): admin only, dismissed -> open,
--      written reason of at least 10 characters (trimmed, at most 500), writes
--      one admin_actions row ('report_reopen') holding the report id, the
--      previous reviewer and time, and the reason. The report must still name a
--      thread that exists, and not be older than 90 days (tunable constant,
--      owner decision).
--   Reopening restores admin access to that thread through the existing messages
--   policy, and nothing else.
--
-- ROLLBACK: drop trigger reports_protect_review on public.reports; drop function
-- public.admin_reopen_report(uuid, text); drop function public.reports_protect_review();
-- (admin_dismiss_report must then be restored without the flag line; see below.)
-- LIMITATION: admin_actions rows written by reopen are history and are not removed
-- by rollback.

create or replace function public.reports_protect_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reporter_id is distinct from old.reporter_id
     or new.reported_id is distinct from old.reported_id
     or new.reason is distinct from old.reason
     or new.created_at is distinct from old.created_at
     or new.connect_request_id is distinct from old.connect_request_id then
    -- connect_request_id may become null when its thread is deleted
    -- (FK on delete set null); that is the only permitted change.
    if not (new.connect_request_id is null and old.connect_request_id is not null
            and new.reporter_id = old.reporter_id and new.reported_id = old.reported_id
            and new.reason = old.reason and new.created_at = old.created_at) then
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
revoke all on function public.reports_protect_review() from public, anon, authenticated;

drop trigger if exists reports_protect_review on public.reports;
create trigger reports_protect_review
  before update on public.reports
  for each row execute function public.reports_protect_review();

-- admin_dismiss_report must announce itself to the guard. Same body as production
-- (read 2026-12-17) plus one set_config line; verify the live text before use.
create or replace function public.admin_dismiss_report(report_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r public.reports%rowtype;
begin
  if not public.is_admin() then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform set_config('app.report_review', 'on', true);
  update public.reports
  set status = 'dismissed', reviewed_by = auth.uid(), reviewed_at = now()
  where id = report_id and status = 'open'
  returning * into r;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.connect_requests cr
  set status = 'admin_resolved'
  where cr.status = 'pending'
    and ((cr.requester_id = r.reporter_id and cr.recipient_id = r.reported_id)
      or (cr.requester_id = r.reported_id and cr.recipient_id = r.reporter_id));
  perform set_config('app.report_review', 'off', true);
end;
$$;

create or replace function public.admin_reopen_report(p_report_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.reports%rowtype;
  why text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_admin() then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if char_length(why) < 10 or char_length(why) > 500 then
    raise exception 'reopen_reason_invalid' using errcode = '22023';
  end if;
  select * into r from public.reports where id = p_report_id for update;
  if not found or r.status <> 'dismissed' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if r.created_at < now() - interval '90 days' then
    raise exception 'report_too_old_to_reopen' using errcode = '22023';
  end if;
  if r.connect_request_id is null
     or not exists (select 1 from public.connect_requests c where c.id = r.connect_request_id) then
    raise exception 'report_has_no_thread' using errcode = '22023';
  end if;
  perform set_config('app.report_review', 'on', true);
  update public.reports set status = 'open', reviewed_by = null, reviewed_at = null where id = p_report_id;
  perform set_config('app.report_review', 'off', true);
  insert into public.admin_actions (admin_id, action, target_id, target_label, detail)
  values (auth.uid(), 'report_reopen', r.reported_id, 'report ' || r.id::text,
          'previous reviewer ' || coalesce(r.reviewed_by::text, '-') || ' at ' || coalesce(r.reviewed_at::text, '-') || '; reason: ' || why);
end;
$$;
revoke all on function public.admin_reopen_report(uuid, text) from public, anon;
grant execute on function public.admin_reopen_report(uuid, text) to authenticated;
