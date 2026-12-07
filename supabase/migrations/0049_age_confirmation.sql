-- 0049: a private, dated record that a member confirmed they are 18 or older.
--
-- Self-attestation only. No date of birth, no ID, no record of how the
-- member confirmed: one row per account holding the time it happened
-- (Zalman, 4 Dec 2026). The Privacy Policy describes exactly this.
--
-- Two ways a row is written, both server-side and both stamped with the
-- database's clock rather than anything the client sends:
--   1. Email sign-up: the form ticks the box and sends `age_confirmed: true`
--      in the sign-up metadata. A trigger on auth.users records it as the
--      account is created.
--   2. Everyone else (Google sign-ups, accounts created before this): the
--      one-time /confirm-age screen calls public.confirm_age().
--
-- Nothing is enforced here. The app's page gate reads this table, and
-- 0050 adds the database rules that depend on it. Apply this one BEFORE
-- the app change is deployed; it changes nothing members can see.
--
-- No backfill on purpose: accepting the Terms at sign-up is not this
-- confirmation, so existing members have no row until they confirm.
--
-- Safe to re-run.

create table if not exists public.age_confirmations (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  confirmed_at timestamptz not null default now()
);

comment on table public.age_confirmations is
  'One row per account that confirmed it is 18+. Written only by confirm_age() and the sign-up trigger. Readable by the member and admins, never by other members.';

alter table public.age_confirmations enable row level security;

-- Reads only. There are deliberately no insert, update or delete policies:
-- a member cannot write, alter or remove the record through the API, and
-- it goes when the account is deleted (cascade).
revoke all on public.age_confirmations from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.age_confirmations from authenticated;
grant select on public.age_confirmations to authenticated;

drop policy if exists "Members can see their own age confirmation" on public.age_confirmations;
create policy "Members can see their own age confirmation"
  on public.age_confirmations for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- ─── confirm_age(): the one-time screen ─────────────────────────────────
-- Records the caller only (auth.uid(), never an argument), at the server's
-- time. A second call keeps the first time, so it is safe to retry.

create or replace function public.confirm_age()
returns timestamptz
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  stamped timestamptz;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  insert into public.age_confirmations (user_id)
  values (uid)
  on conflict (user_id) do nothing;

  select a.confirmed_at into stamped
  from public.age_confirmations a
  where a.user_id = uid;

  return stamped;
end;
$$;

revoke all on function public.confirm_age() from public, anon;
grant execute on function public.confirm_age() to authenticated;

-- ─── sign-up trigger: the email form's checkbox ─────────────────────────
-- Reads the metadata only as the account is created. Metadata a member
-- edits later has no effect, and an account created without the flag
-- (Google, or an older form) simply gets no row and sees the screen once.
-- Separate from handle_new_user so the profile insert is left untouched.

create or replace function public.record_signup_age_confirmation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.raw_user_meta_data ->> 'age_confirmed', '') = 'true' then
    insert into public.age_confirmations (user_id)
    values (new.id)
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.record_signup_age_confirmation() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_age_confirmation on auth.users;
create trigger on_auth_user_created_age_confirmation
  after insert on auth.users
  for each row execute function public.record_signup_age_confirmation();

-- ─── helpers for 0050 and the API ───────────────────────────────────────
-- In `private` (created by 0048), so neither is exposed as an RPC.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- True when the caller has confirmed.
create or replace function private.age_confirmed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.age_confirmations a
    where a.user_id = auth.uid()
  );
$$;

revoke all on function private.age_confirmed() from public, anon;
grant execute on function private.age_confirmed() to authenticated;

-- ─── rollback ───────────────────────────────────────────────────────────
-- Only after 0050 has been rolled back (its policies call age_confirmed()).
-- The last line deletes every recorded confirmation; skip it to keep them.
--
--   drop trigger if exists on_auth_user_created_age_confirmation on auth.users;
--   drop function if exists public.record_signup_age_confirmation();
--   drop function if exists public.confirm_age();
--   drop function if exists private.age_confirmed();
--   drop table if exists public.age_confirmations;
