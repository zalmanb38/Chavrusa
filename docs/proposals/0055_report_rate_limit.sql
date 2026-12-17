-- PROPOSED ONLY. NOT APPLIED. Replaces the earlier draft
-- (proposed-migration-report-alert-and-rate-limit.sql); the alert stamp it
-- carried is superseded by notification_claims (0054). Number to be
-- re-checked on main (numbers are provisional). The daily cap below was APPROVED
-- by the owner on 2026-12-17: 10 reports per member per rolling 24 hours, keeping
-- the existing per-target restriction and human moderation review.
--
-- Why the earlier draft was wrong, and what this one does:
--  * Under RLS the filing member has no SELECT policy on public.reports
--    (0026 says so), so a count run as the caller sees nothing and waves
--    everything through. This trigger function is SECURITY DEFINER with an
--    empty search_path, so it sees every row.
--  * Two concurrent inserts could both count 9 and both pass. A
--    transaction-scoped advisory lock keyed on the reporter serialises the
--    check and the insert per reporter.
--  * created_at was client-writable: the insert policy checks only the
--    reporter, so a member could back-date a report (hiding it from the
--    24-hour counts and from the freshness check of admin alerts) or
--    future-date one. The trigger now overwrites it with the database
--    clock, so report timestamps are database-owned.
--  * Production (read-only catalog check, 2026-12-17) shows `authenticated`
--    holds table-wide INSERT/UPDATE/DELETE on reports and the insert policy
--    checks only reporter_id, so a member could also supply `status`
--    ('dismissed' hides the report from the open queue and the digest),
--    `reviewed_by`/`reviewed_at` (forge a review by a named admin), an
--    unbounded `reason`, and any `connect_request_id`. The last matters: the
--    admin policy "Admins can read reported threads" (0022) opens a thread
--    to admins as soon as ANY report names it, so a forged thread id would
--    widen admin access to a conversation. Fixed two ways: column-level
--    INSERT grants (only id, reporter_id, reported_id, reason,
--    connect_request_id), and the trigger below, which forces status and
--    review fields, bounds the reason, and requires the named thread to be
--    one between exactly this reporter and this reported person.
--  * The existing per-target rule (report_rate_clear in the insert policy,
--    one report per person per 24h) has the same race; the same locked
--    section re-checks it, so concurrency cannot slip a second report on
--    the same target through either.

-- Column-level privileges. RLS already denies UPDATE and DELETE (there is no
-- policy), these revokes are defence in depth. SELECT stays: the admin policy
-- needs it.
revoke insert, update, delete, truncate, references, trigger on public.reports from anon, authenticated;
revoke select on public.reports from anon;
grant insert (id, reporter_id, reported_id, reason, connect_request_id) on public.reports to authenticated;

create or replace function public.limit_reports_per_day()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap constant integer := 10;  -- approved by the owner 2026-12-17
begin
  perform pg_advisory_xact_lock(hashtextextended('report:' || new.reporter_id::text, 0));

  -- Database-owned fields: whatever the client sent is discarded.
  new.created_at  := now();
  new.status      := 'open';
  new.reviewed_by := null;
  new.reviewed_at := null;

  new.reason := btrim(new.reason);
  if new.reason is null or length(new.reason) = 0 or length(new.reason) > 2000 then
    raise exception 'report_reason_invalid' using errcode = '22023';
  end if;

  -- A report may name a conversation only if it is one between this
  -- reporter and this reported person.
  if new.connect_request_id is not null and not exists (
       select 1 from public.connect_requests cr
        where cr.id = new.connect_request_id
          and ((cr.requester_id = new.reporter_id and cr.recipient_id = new.reported_id)
            or (cr.requester_id = new.reported_id and cr.recipient_id = new.reporter_id))) then
    raise exception 'report_thread_invalid' using errcode = '22023';
  end if;

  if (select count(*) from public.reports r
       where r.reporter_id = new.reporter_id
         and r.created_at > now() - interval '24 hours') >= v_cap then
    raise exception 'report_rate_limited' using errcode = '42501';
  end if;

  if exists (select 1 from public.reports r
              where r.reporter_id = new.reporter_id
                and r.reported_id = new.reported_id
                and r.created_at > now() - interval '24 hours') then
    raise exception 'report_rate_limited' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.limit_reports_per_day() from public, anon, authenticated;

drop trigger if exists limit_reports_per_day on public.reports;
create trigger limit_reports_per_day
  before insert on public.reports
  for each row execute function public.limit_reports_per_day();

-- ---------------------------------------------------------------------
-- OPTIONAL, separate owner decision (not part of the above):
-- Policy "Admins can read reported threads" (0022) opens a conversation to
-- admins once ANY report names it, and since 0025 keeps reports forever, so
-- that access never ends. With connect_request_id now validated above, the
-- forged-thread route is closed; narrowing the policy to open reports would
-- also end access after review:
--   alter policy "Admins can read reported threads" on public.connect_requests
--     using (public.is_admin() and exists (select 1 from public.reports r
--            where r.connect_request_id = connect_requests.id and r.status = 'open'));
-- (Check the live policy text first; the messages policy needs the same.)
