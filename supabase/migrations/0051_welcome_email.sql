-- 0051: durable, exactly-once record for the one-time welcome email.
--
-- Nothing here sends anything. The app sends only when WELCOME_EMAIL_ENABLED
-- is "true" in Vercel (default off) and only after claim_welcome_email()
-- hands it a row; this file just gives that claim somewhere safe to live.
--
-- Never retroactive: eligible_after starts as 'infinity' (nothing can be
-- claimed). The first time the app runs with WELCOME_EMAIL_ENABLED=true it
-- calls arm_welcome_email(), which stamps eligible_after = now() ONCE. Only
-- accounts created after that moment can ever be claimed, so everyone who
-- exists before activation (including people who sign up between deploy and
-- activation) is out of scope for good. Accounts older than 7 days are also
-- never claimed.
--
-- claim_welcome_email(user) is the single place eligibility lives, and fails
-- closed: it returns a row only when ALL of these hold --
--   * a confirmed email address
--   * a recorded 18+ confirmation (0049)
--   * a profile that is not suspended, and an account not banned/deleted
--   * the member has not turned community email off (new_member_emails)
--   * no claim has ever been made for this member
-- The insert into welcome_emails is the lock: the primary key means only one
-- of several concurrent callers wins, and a row is never deleted except to
-- release a claim when the mail provably was not sent.
--
-- Safe to re-run.

create table if not exists public.welcome_email_settings (
  singleton      boolean primary key default true check (singleton),
  eligible_after timestamptz not null default 'infinity'
);

insert into public.welcome_email_settings (singleton) values (true)
on conflict (singleton) do nothing;

-- Stamps the activation moment, once. Later calls change nothing.
create or replace function public.arm_welcome_email()
returns timestamptz
language sql
volatile
security definer
set search_path = ''
as $$
  update public.welcome_email_settings
  set eligible_after = now()
  where singleton and eligible_after = 'infinity'
  returning eligible_after;
  select eligible_after from public.welcome_email_settings where singleton;
$$;

create table if not exists public.welcome_emails (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  -- claimed: a send was started and has not been reported on. Treated as
  --   "may have been delivered": never resent.
  -- sent / failed / unknown: the outcome recorded afterwards.
  status      text not null default 'claimed'
              check (status in ('claimed', 'sent', 'failed', 'unknown')),
  claimed_at  timestamptz not null default now(),
  finished_at timestamptz,
  detail      text
);

alter table public.welcome_email_settings enable row level security;
alter table public.welcome_emails enable row level security;
-- No policies: members and anon cannot read or write either table. Only the
-- service role (server-side) touches them.
revoke all on public.welcome_email_settings from anon, authenticated;
revoke all on public.welcome_emails from anon, authenticated;

create or replace function public.claim_welcome_email(p_user uuid)
returns table (email text, locale text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_after  timestamptz;
  v_email  text;
  v_locale text;
begin
  select s.eligible_after into v_after
  from public.welcome_email_settings s where s.singleton;
  if v_after is null then return; end if;

  select u.email, u.raw_user_meta_data ->> 'locale'
    into v_email, v_locale
  from auth.users u
  where u.id = p_user
    and u.deleted_at is null
    and u.email is not null
    and u.email_confirmed_at is not null
    and u.created_at >= v_after
    and u.created_at > now() - interval '7 days'
    and (u.banned_until is null or u.banned_until < now());
  if v_email is null then return; end if;

  if not exists (select 1 from public.age_confirmations a where a.user_id = p_user) then
    return;
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_user and p.suspended is false
  ) then
    return;
  end if;

  if exists (
    select 1 from public.notification_preferences np
    where np.id = p_user and np.new_member_emails is not true
  ) then
    return;
  end if;

  insert into public.welcome_emails (user_id) values (p_user)
  on conflict (user_id) do nothing;
  if not found then return; end if;

  return query select v_email, v_locale;
end;
$$;

revoke all on function public.claim_welcome_email(uuid) from public, anon, authenticated;
grant execute on function public.claim_welcome_email(uuid) to service_role;
revoke all on function public.arm_welcome_email() from public, anon, authenticated;
grant execute on function public.arm_welcome_email() to service_role;

-- ─── rollback ───────────────────────────────────────────────────────────
--   drop function if exists public.claim_welcome_email(uuid);
--   drop function if exists public.arm_welcome_email();
--   drop table if exists public.welcome_emails;
--   drop table if exists public.welcome_email_settings;
