-- Rollback for 0082 (needs Zalman's approval). Drops only what 0082 added.
drop table if exists public.session_reminder_log;
alter table public.notification_preferences
  drop column if exists session_reminders,
  drop column if exists reminder_time_zone;
