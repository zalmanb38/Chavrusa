-- Migration 0058 (release 2026-12-17). Source: ACCOUNT-PRIVACY-01,
-- Codex review of PR #167.
--
-- Records profile-photo files that could not be removed from storage after a
-- member's login was deleted, so the information needed to finish the cleanup is
-- not lost. Written only by the service role (account deletion code); the app
-- works without it (it logs the paths instead and retries nothing).
--
-- No retention policy is invented here: a row lives only until its file has been
-- removed, then the retry code deletes it. Rows hold a storage path and a reason,
-- no names or contact details.
begin;

create table if not exists public.photo_cleanup_queue (
  id           uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  reason       text not null default '',
  created_at   timestamptz not null default now()
);

alter table public.photo_cleanup_queue enable row level security;
-- No policies: members and visitors can neither read nor write it.
revoke all on public.photo_cleanup_queue from public, anon, authenticated;
grant select, insert, update, delete on public.photo_cleanup_queue to service_role;

commit;
