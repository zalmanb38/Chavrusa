-- 0082: session reminders, dry-run foundation.
-- 0081 is PR #217 and 0078 is reserved, so 0082 was the next free number on 22 Dec 2026.
-- Adds no delivery. Reminders are opt-in (default off) and the log is private.
alter table public.notification_preferences
  add column if not exists session_reminders boolean not null default false,
  add column if not exists reminder_time_zone text
    check (reminder_time_zone is null or char_length(reminder_time_zone) between 1 and 64);

comment on column public.notification_preferences.session_reminders is
  'Member opted in to reminders before confirmed sessions. Default off; own-row update only.';

-- One row per person, occurrence and lead: the key is the dedupe anchor
-- ("<user>:<session-or-seder-date>:24h"). mode records whether the row is
-- only what WOULD have been sent (dry_run) or a real send (sent, used only
-- after separate approval).
create table if not exists public.session_reminder_log (
  key text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  occurrence_at timestamptz not null,
  lead text not null check (lead in ('24h', '1h')),
  mode text not null check (mode in ('dry_run', 'sent')),
  channels text[] not null default '{}',
  skip_reason text,
  decided_at timestamptz not null default now()
);
create index if not exists session_reminder_log_decided_idx
  on public.session_reminder_log (decided_at);
create index if not exists session_reminder_log_user_day_idx
  on public.session_reminder_log (user_id, decided_at) where mode = 'sent';

alter table public.session_reminder_log enable row level security;
revoke all on public.session_reminder_log from public, anon, authenticated;
grant all on public.session_reminder_log to service_role;
-- No policies on purpose: service role only; members never read this table.
