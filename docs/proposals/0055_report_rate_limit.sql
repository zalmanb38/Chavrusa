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
--  * The existing per-target rule (report_rate_clear in the insert policy,
--    one report per person per 24h) has the same race; the same locked
--    section re-checks it, so concurrency cannot slip a second report on
--    the same target through either.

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

  -- Database-owned timestamp: whatever the client sent is discarded.
  new.created_at := now();

  if (select count(*) from public.reports r
       where r.reporter_id = new.reporter_id
         and r.created_at > now() - interval '24 hours') >= v_cap then
    raise exception 'report_rate_limited' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.reports r
              where r.reporter_id = new.reporter_id
                and r.reported_id = new.reported_id
                and r.created_at > now() - interval '24 hours') then
    raise exception 'report_rate_limited' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function public.limit_reports_per_day() from public, anon, authenticated;

drop trigger if exists limit_reports_per_day on public.reports;
create trigger limit_reports_per_day
  before insert on public.reports
  for each row execute function public.limit_reports_per_day();
