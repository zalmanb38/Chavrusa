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
--   * a signed-in member: read, revoke, tune (locale, details) and delete only
--     THEIR OWN rows. Members cannot INSERT directly: a device is registered
--     only by the server through register_push_device(), which re-keys a
--     device that changes hands (shared phone) and returns the same neutral
--     result whether or not the token existed (no probing of other accounts'
--     tokens), and which fixes created_at/last_seen_at.
--   * only the server (service role) sends. No admin policy: tokens are not
--     shown to admins in the dashboard.
--   * Web endpoints must be on an allow-list of real push services (no
--     localhost, no private addresses, no userinfo or port): SQL check below.
--     The sender must still refuse private addresses after DNS resolution and
--     must not follow redirects.
--   * deleting the account removes every row (on delete cascade).
-- Nothing sends push yet; the delivery code stays behind a flag.
--
-- Preflight: none (new table). Safe to re-run.
-- Rollback: docs/operations/rollbacks/0084-0085-rollback.sql
-- Test: scripts/test-channels-db.mjs (RUN_PG_TESTS=1, throwaway Postgres)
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
    (platform = 'web'
      and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^[:space:]]*$'
      and p256dh is not null and auth_secret is not null)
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
  perform pg_advisory_xact_lock(hashtext('push:' || new.user_id::text));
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
  before insert or update of revoked_at, user_id on public.push_subscriptions
  for each row execute function public.limit_push_subscriptions();

alter table public.push_subscriptions enable row level security;

drop policy if exists push_select_own on public.push_subscriptions;
create policy push_select_own on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists push_insert_own on public.push_subscriptions;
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
grant delete on public.push_subscriptions to authenticated;
grant update (locale, app_version, show_details, last_seen_at, revoked_at) on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

-- Server-side registration. Callable only by the service role; the route checks
-- the member's session first and passes THEIR id. A token already stored for
-- another member moves to this one (the device changed hands) and the
-- previous owner stops receiving alerts on it. Always returns the row id.
create or replace function public.register_push_device(
  p_user uuid, p_platform text, p_endpoint text, p_p256dh text, p_auth text,
  p_locale text default null, p_app_version text default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  insert into public.push_subscriptions (user_id, platform, endpoint, p256dh, auth_secret, locale, app_version)
  values (p_user, p_platform, p_endpoint, p_p256dh, p_auth, p_locale, p_app_version)
  on conflict (platform, endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth_secret = excluded.auth_secret,
        locale = excluded.locale,
        app_version = excluded.app_version,
        revoked_at = null,
        last_seen_at = now(),
        show_details = case when public.push_subscriptions.user_id = excluded.user_id
                            then public.push_subscriptions.show_details else false end
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.register_push_device(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.register_push_device(uuid, text, text, text, text, text, text) to service_role;

-- Retention: revoked devices and devices unseen for a year.
create or replace function public.purge_push_subscriptions(p_revoked_days int default 30, p_idle_days int default 365)
returns bigint language sql security invoker set search_path = public as $$
  with d as (
    delete from public.push_subscriptions
    where (revoked_at is not null and revoked_at < now() - make_interval(days => p_revoked_days))
       or last_seen_at < now() - make_interval(days => p_idle_days)
    returning 1)
  select count(*) from d $$;
revoke all on function public.purge_push_subscriptions(int, int) from public, anon, authenticated;
grant execute on function public.purge_push_subscriptions(int, int) to service_role;

commit;
