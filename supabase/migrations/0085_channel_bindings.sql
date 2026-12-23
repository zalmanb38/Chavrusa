-- 0085: channel bindings (WhatsApp, SMS commands, voice). DRAFT, NOT APPLIED.
--
-- A binding links ONE phone number to ONE member for one channel, only after
-- the member proves they control the number. It is how a WhatsApp message or a
-- text from a kosher phone is recognised as a member without a second account.
--
-- Safety rules built in:
--   * Proof comes from the SERVER only. Members cannot insert or update
--     bindings or mark one verified; they can read theirs and unlink it.
--   * A verified number belongs to one member at a time per channel (unique
--     index), so a shared phone cannot act for two accounts.
--   * Recycled numbers: a binding must be re-confirmed (reconfirm_after,
--     default 180 days); the server revokes bindings that bounce or are
--     reported, and a new owner of the number can request a revoke by STOP.
--   * Consent: opted_in_at is set when the member agrees to messages on that
--     channel; opted_out_at when they stop. Withdrawing never needs the code.
--   * Deleting the account deletes the bindings (cascade). The events table
--     keeps only a salted hash of the number and no user id (user_id set null)
--     for consent evidence; its retention period needs the lawyer's answer.
--   * Pending (unverified) bindings: at most 3 per member, expire after 1 hour.
--
-- Preflight: none (new tables). Safe to re-run.
-- Rollback: docs/operations/rollbacks/0084-0085-rollback.sql
-- Test: supabase/tests/0084_0085_channels.sql, scripts/test-channels-db.mjs
begin;
set local lock_timeout = '5s';

create table if not exists public.channel_bindings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null check (channel in ('whatsapp', 'sms_commands', 'voice')),
  address text not null check (address ~ '^\+[1-9][0-9]{7,14}$'),
  -- Verification (server only): hash of the one-time code, attempts, expiry.
  code_hash text,
  code_expires_at timestamptz,
  attempts int not null default 0 check (attempts between 0 and 10),
  verified_at timestamptz,
  last_confirmed_at timestamptz,
  reconfirm_after timestamptz,
  locale text check (locale is null or locale in ('en', 'he', 'fr', 'es', 'yi')),
  opted_in_at timestamptz,
  opted_out_at timestamptz,
  consent_version text,
  revoked_at timestamptz,
  revoked_reason text check (revoked_reason is null or revoked_reason in
    ('member_unlinked', 'stop_reply', 'number_reassigned', 'bounced', 'admin_safety', 'expired')),
  created_at timestamptz not null default now(),
  constraint binding_verified_has_consent check (verified_at is null or opted_in_at is not null)
);

-- One member per verified, active number per channel.
create unique index if not exists channel_bindings_one_owner
  on public.channel_bindings (channel, address)
  where verified_at is not null and revoked_at is null;
create index if not exists channel_bindings_user
  on public.channel_bindings (user_id) where revoked_at is null;

create or replace function public.limit_pending_bindings()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.verified_at is null and (
    select count(*) from public.channel_bindings
    where user_id = new.user_id and verified_at is null and revoked_at is null
      and created_at > now() - interval '1 hour'
  ) >= 3 then
    raise exception 'too many pending bindings' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists channel_bindings_pending_limit on public.channel_bindings;
create trigger channel_bindings_pending_limit
  before insert on public.channel_bindings
  for each row execute function public.limit_pending_bindings();

alter table public.channel_bindings enable row level security;
drop policy if exists binding_select_own on public.channel_bindings;
create policy binding_select_own on public.channel_bindings
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists binding_delete_own on public.channel_bindings;
create policy binding_delete_own on public.channel_bindings
  for delete to authenticated using (user_id = (select auth.uid()));

-- Members can read non-secret columns and delete (unlink). Nothing else.
revoke all on public.channel_bindings from anon, authenticated;
grant select (id, user_id, channel, address, verified_at, last_confirmed_at, reconfirm_after,
              locale, opted_in_at, opted_out_at, revoked_at, created_at)
  on public.channel_bindings to authenticated;
grant delete on public.channel_bindings to authenticated;
grant all on public.channel_bindings to service_role;

-- Consent and security evidence. Server only; no member access at all.
create table if not exists public.channel_binding_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  channel text not null,
  address_hash text not null check (address_hash ~ '^[0-9a-f]{64}$'),
  event text not null check (event in
    ('code_sent', 'verified', 'opt_in', 'opt_out', 'unlinked', 'revoked', 'reconfirmed', 'refused')),
  detail text check (detail is null or length(detail) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists channel_binding_events_hash
  on public.channel_binding_events (address_hash, created_at desc);
alter table public.channel_binding_events enable row level security;
revoke all on public.channel_binding_events from anon, authenticated;
grant all on public.channel_binding_events to service_role;
grant usage, select on sequence public.channel_binding_events_id_seq to service_role;

commit;
