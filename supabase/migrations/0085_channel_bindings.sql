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
--   * Recycled numbers: a binding is only usable while reconfirm_after is in
--     the future (default 90 days). Lookups MUST go through
--     find_active_binding(), which enforces that in SQL. A new owner who proves
--     control of a number takes it over through verify_channel_binding(), which
--     revokes the previous owner's binding (reason number_reassigned) in the
--     same transaction. State-changing commands over a channel should also ask
--     for fresh proof when last_confirmed_at is older than 30 days (code).
--   * Consent: opted_in_at is set when the member agrees to messages on that
--     channel; opted_out_at when they stop. Withdrawing never needs the code.
--   * Deleting the account deletes the bindings (cascade). The events table
--     keeps only a salted hash of the number and no user id (user_id set null)
--     for consent evidence; its retention period needs the lawyer's answer.
--   * Secrets: code_hash and address_hash must be HMACs with a server-held pepper
--     (a bare hash of a phone number or a 6-digit code can be enumerated). The code
--     hash is cleared on verification. After 5 wrong attempts the server must stop
--     accepting codes (the column allows up to 10 so a late attempt cannot error).
--   * An opt-out on sms_commands must also set notification_preferences.sms_opted_out_at
--     (and the reverse), so the two records never disagree (project rule: SMS only to
--     US/Canada numbers; the server refuses other countries for sms_commands).
--   * Pending (unverified) bindings: at most 3 per member, expire after 1 hour.
--
-- Preflight: none (new tables). Safe to re-run.
-- Rollback: docs/operations/rollbacks/0084-0085-rollback.sql
-- Test: scripts/test-channels-db.mjs (RUN_PG_TESTS=1, throwaway Postgres)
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
  reconfirm_after timestamptz not null default (now() + interval '90 days'),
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
  perform pg_advisory_xact_lock(hashtext('bind:' || new.user_id::text));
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

-- Members can read non-secret columns of their own bindings. Nothing else: unlinking
-- goes through the server (unlink_channel_binding), which records the event first,
-- so a member cannot erase a STOP or consent record by deleting the row.
revoke all on public.channel_bindings from anon, authenticated;
grant select (id, user_id, channel, address, verified_at, last_confirmed_at, reconfirm_after,
              locale, opted_in_at, opted_out_at, revoked_at, created_at)
  on public.channel_bindings to authenticated;
grant all on public.channel_bindings to service_role;



-- Consent and security evidence. Server only; no member access at all.
create table if not exists public.channel_binding_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  channel text not null,
  address_hash text not null check (address_hash ~ '^[0-9a-f]{64}$'),
  event text not null check (event in
    ('code_sent', 'verified', 'opt_in', 'opt_out', 'unlinked', 'revoked', 'reconfirmed', 'refused')),
  -- Fixed vocabulary only (e.g. 'number_reassigned', a consent version): never a number or message text.
  detail text check (detail is null or detail ~ '^[a-z0-9_.:-]{1,60}$'),
  created_at timestamptz not null default now()
);
create index if not exists channel_binding_events_hash
  on public.channel_binding_events (address_hash, created_at desc);
alter table public.channel_binding_events enable row level security;
revoke all on public.channel_binding_events from anon, authenticated;
grant all on public.channel_binding_events to service_role;
grant usage, select on sequence public.channel_binding_events_id_seq to service_role;

-- The ONLY lookup the message handlers may use: verified, not revoked, not
-- opted out, and re-confirmed recently enough.
create or replace function public.find_active_binding(p_channel text, p_address text)
returns uuid language sql stable security invoker set search_path = public as $$
  select user_id from public.channel_bindings
  where channel = p_channel and address = p_address
    and verified_at is not null and revoked_at is null and opted_out_at is null
    and reconfirm_after > now()
  limit 1 $$;

-- Marks a binding verified after the server checked the code. Takes the number
-- over from any previous owner. p_address_hash is HMAC(pepper, number) computed
-- by the server (never a bare hash of the number; the pepper lives in Vercel).
create or replace function public.verify_channel_binding(p_binding uuid, p_address_hash text, p_consent_version text)
returns void language plpgsql security invoker set search_path = public as $$
declare b public.channel_bindings%rowtype; old record;
begin
  select * into b from public.channel_bindings where id = p_binding for update;
  if not found or b.revoked_at is not null then raise exception 'binding not available' using errcode = 'P0002'; end if;
  for old in
    select id, user_id from public.channel_bindings
    where channel = b.channel and address = b.address and verified_at is not null and revoked_at is null and id <> b.id
    for update
  loop
    update public.channel_bindings set revoked_at = now(), revoked_reason = 'number_reassigned' where id = old.id;
    insert into public.channel_binding_events (user_id, channel, address_hash, event, detail)
      values (old.user_id, b.channel, p_address_hash, 'revoked', 'number_reassigned');
  end loop;
  update public.channel_bindings
     set verified_at = now(), last_confirmed_at = now(), reconfirm_after = now() + interval '90 days',
         opted_in_at = coalesce(opted_in_at, now()), opted_out_at = null, consent_version = p_consent_version,
         code_hash = null, code_expires_at = null, attempts = 0
   where id = b.id;
  insert into public.channel_binding_events (user_id, channel, address_hash, event, detail)
    values (b.user_id, b.channel, p_address_hash, 'verified', p_consent_version);
end $$;

-- Starts verification: at most 3 codes per number per hour (whoever asks), recorded as events.
create or replace function public.request_binding_code(
  p_user uuid, p_channel text, p_address text, p_address_hash text, p_code_hash text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('code:' || p_address_hash));
  if (select count(*) from public.channel_binding_events
       where address_hash = p_address_hash and event = 'code_sent' and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'too many codes for this number' using errcode = '54000';
  end if;
  select id into v_id from public.channel_bindings
   where user_id = p_user and channel = p_channel and address = p_address and verified_at is null and revoked_at is null
   limit 1 for update;
  if v_id is null then
    insert into public.channel_bindings (user_id, channel, address, code_hash, code_expires_at)
    values (p_user, p_channel, p_address, p_code_hash, now() + interval '1 hour') returning id into v_id;
  else
    update public.channel_bindings set code_hash = p_code_hash, code_expires_at = now() + interval '1 hour', attempts = 0 where id = v_id;
  end if;
  insert into public.channel_binding_events (user_id, channel, address_hash, event) values (p_user, p_channel, p_address_hash, 'code_sent');
  return v_id;
end $$;

-- Member-requested unlink: the event is written before the row goes.
create or replace function public.unlink_channel_binding(p_user uuid, p_binding uuid, p_address_hash text)
returns boolean language plpgsql security invoker set search_path = public as $$
declare b public.channel_bindings%rowtype;
begin
  select * into b from public.channel_bindings where id = p_binding and user_id = p_user for update;
  if not found then return false; end if;
  insert into public.channel_binding_events (user_id, channel, address_hash, event) values (p_user, b.channel, p_address_hash, 'unlinked');
  delete from public.channel_bindings where id = b.id;
  return true;
end $$;

-- Retention for consent/safety evidence; the period is a legal decision (default 2 years).
create or replace function public.purge_channel_binding_events(p_days int default 730)
returns bigint language sql security invoker set search_path = public as $$
  with d as (delete from public.channel_binding_events where created_at < now() - make_interval(days => p_days) returning 1)
  select count(*) from d $$;

revoke all on function public.find_active_binding(text, text), public.verify_channel_binding(uuid, text, text),
  public.unlink_channel_binding(uuid, uuid, text), public.purge_channel_binding_events(int),
  public.request_binding_code(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.find_active_binding(text, text), public.verify_channel_binding(uuid, text, text),
  public.unlink_channel_binding(uuid, uuid, text), public.purge_channel_binding_events(int),
  public.request_binding_code(uuid, text, text, text, text) to service_role;

commit;
