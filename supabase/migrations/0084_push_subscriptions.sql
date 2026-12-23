-- 0084: push subscriptions (web push, iOS APNs, Android FCM). DRAFT, NOT APPLIED.
--
-- One row per member device that agreed to receive push notifications.
-- Consent = a row with revoked_at null. Turning push off, or signing out of a
-- device, sets revoked_at (or deletes the row).
--
-- Privacy by default: show_details is false, so the lock-screen text is
-- generic ("You have a new update") until the member chooses otherwise.
--
-- Who can do what:
--   * a signed-in member: read, add, revoke and delete only THEIR OWN rows;
--     they cannot change user_id, platform or the token once saved.
--   * only the server (service role) sends. No admin policy: tokens are not
--     shown to admins in the dashboard.
--   * deleting the account removes every row (on delete cascade).
-- Nothing sends push yet; the delivery code stays behind a flag.
--
-- Preflight: none (new table). Safe to re-run.
-- Rollback: docs/operations/rollbacks/0084-0085-rollback.sql
-- Test: supabase/tests/0084_0085_channels.sql, scripts/test-channels-db.mjs
begin;
set local lock_timeout = '5s';

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('web', 'ios', 'android')),
  -- Web: the push service URL (https). iOS/Android: the device token.
  endpoint text not null check (length(endpoint) between 20 and 2048),
  -- Web push keys; null for native tokens.
  p256dh text check (p256dh is null or length(p256dh) <= 256),
  auth_secret text check (auth_secret is null or length(auth_secret) <= 128),
  locale text check (locale is null or locale in ('en', 'he', 'fr', 'es', 'yi')),
  app_version text check (app_version is null or length(app_version) <= 32),
  show_details boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint push_web_shape check (
    (platform = 'web' and endpoint like 'https://%' and p256dh is not null and auth_secret is not null)
    or (platform <> 'web' and p256dh is null and auth_secret is null)
  )
);

create unique index if not exists push_subscriptions_token_uniq
  on public.push_subscriptions (platform, endpoint);
create index if not exists push_subscriptions_user_active
  on public.push_subscriptions (user_id) where revoked_at is null;

-- At most 10 active devices per member (bounds abuse and fan-out cost).
create or replace function public.limit_push_subscriptions()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.revoked_at is null and (
    select count(*) from public.push_subscriptions
    where user_id = new.user_id and revoked_at is null and id is distinct from new.id
  ) >= 10 then
    raise exception 'too many push devices' using errcode = '54000';
  end if;
  return new;
end $$;

drop trigger if exists push_subscriptions_limit on public.push_subscriptions;
create trigger push_subscriptions_limit
  before insert or update of revoked_at on public.push_subscriptions
  for each row execute function public.limit_push_subscriptions();

alter table public.push_subscriptions enable row level security;

drop policy if exists push_select_own on public.push_subscriptions;
create policy push_select_own on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists push_insert_own on public.push_subscriptions;
create policy push_insert_own on public.push_subscriptions
  for insert to authenticated with check (user_id = (select auth.uid()) and revoked_at is null);
drop policy if exists push_update_own on public.push_subscriptions;
create policy push_update_own on public.push_subscriptions
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists push_delete_own on public.push_subscriptions;
create policy push_delete_own on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

-- Column-level rights: a member may only touch these after the row exists.
revoke all on public.push_subscriptions from anon, authenticated;
-- The web-push secrets (p256dh, auth_secret) are write-only for members: the
-- browser sends them once, only the server ever reads them back.
grant select (id, user_id, platform, endpoint, locale, app_version, show_details, created_at, last_seen_at, revoked_at)
  on public.push_subscriptions to authenticated;
grant insert, delete on public.push_subscriptions to authenticated;
grant update (locale, app_version, show_details, last_seen_at, revoked_at) on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

commit;
