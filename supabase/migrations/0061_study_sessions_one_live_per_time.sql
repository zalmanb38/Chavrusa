-- One live (proposed or confirmed) session per connection per instant.
-- From SCHEDULE-QA-01 Part A, index only: the guard trigger and the recurring
-- seder tables of that proposal are deliberately NOT part of this release.
--
-- Preflight (read-only; production had 0 on 2026-12-17):
--   select connect_request_id, scheduled_at, count(*) from public.study_sessions
--   where status in ('proposed','confirmed') group by 1,2 having count(*) > 1;
-- Rollback: drop index public.study_sessions_one_live_per_time;
-- Safe to re-run.
create unique index if not exists study_sessions_one_live_per_time
  on public.study_sessions (connect_request_id, scheduled_at)
  where status in ('proposed', 'confirmed');
