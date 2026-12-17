-- PROPOSED ONLY. NOT APPLIED. Next free migration number on main: 0054
-- (re-check main and open PRs before use). Apply only through the owner's
-- local Claude Code after separate approval.
--
-- Durable, atomic claims for one-shot notifications (activity emails and
-- texts, report alerts). Replaces the per-process memo in
-- src/lib/notify-guard.ts, which cannot stop duplicates across workers.
--
-- Semantics (the "explicit recovery" rules):
--   claimed  a worker holds the claim and is sending.
--   sent / skipped   final.
--   failed   the provider refused or errored; final, never auto-resent.
--   unknown  a claim was interrupted (worker died before finishing). For
--            member-facing kinds this is final: a resend could duplicate a
--            text that costs money, so it is NEVER retried automatically.
--   released provably not sent (no key, rate limited): the row is deleted so
--            a later attempt inside the freshness window may claim again.
-- Admin-facing kinds (report alerts) may opt in to ONE re-take of an
-- interrupted claim, because a lost alert is worse than a duplicate.
--
-- Freshness is judged on the database clock, from the row's own timestamp
-- (also written by the database), so there is no app/DB clock skew and a
-- timestamp in the future is refused instead of counting as fresh.

create table if not exists public.notification_claims (
  key         text primary key,
  kind        text not null,
  status      text not null default 'claimed'
              check (status in ('claimed', 'sent', 'skipped', 'failed', 'unknown')),
  attempts    integer not null default 1,
  claimed_at  timestamptz not null default now(),
  finished_at timestamptz,
  detail      text
);

alter table public.notification_claims enable row level security;
revoke all on public.notification_claims from public, anon, authenticated;
-- No policies: only the service role (which bypasses RLS) can touch it.

create or replace function public.claim_notification(
  p_key               text,
  p_kind              text,
  p_written_at        timestamptz,
  p_window            interval default interval '10 minutes',
  p_stale_after       interval default interval '2 minutes',
  p_retry_interrupted boolean  default false,
  p_max_attempts      integer  default 2
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Stale, missing or future-dated events never qualify as fresh.
  if p_written_at is null
     or p_written_at > clock_timestamp()
     or clock_timestamp() - p_written_at > p_window then
    return 'stale';
  end if;

  -- The unique key makes this atomic across any number of workers: exactly
  -- one concurrent insert succeeds, the rest see a conflict.
  insert into public.notification_claims (key, kind)
  values (p_key, p_kind)
  on conflict (key) do nothing;
  if found then
    return 'claimed';
  end if;

  -- A claim that never finished (worker died mid-send).
  if p_retry_interrupted then
    update public.notification_claims
       set attempts = attempts + 1,
           claimed_at = clock_timestamp(),
           detail = 'interrupted claim re-taken'
     where key = p_key
       and status = 'claimed'
       and claimed_at < clock_timestamp() - p_stale_after
       and attempts < p_max_attempts;
    if found then
      return 'claimed';
    end if;
  else
    update public.notification_claims
       set status = 'unknown',
           finished_at = clock_timestamp(),
           detail = 'interrupted before finishing; not resent'
     where key = p_key
       and status = 'claimed'
       and claimed_at < clock_timestamp() - p_stale_after;
  end if;

  return 'duplicate';
end;
$$;

create or replace function public.finish_notification(
  p_key    text,
  p_status text,
  p_detail text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status = 'released' then
    delete from public.notification_claims
     where key = p_key and status = 'claimed';
    return found;
  end if;
  if p_status not in ('sent', 'skipped', 'failed', 'unknown') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  update public.notification_claims
     set status = p_status,
         finished_at = clock_timestamp(),
         detail = left(p_detail, 300)
   where key = p_key and status = 'claimed';
  return found;
end;
$$;

revoke all on function public.claim_notification(text, text, timestamptz, interval, interval, boolean, integer)
  from public, anon, authenticated;
revoke all on function public.finish_notification(text, text, text)
  from public, anon, authenticated;
grant execute on function public.claim_notification(text, text, timestamptz, interval, interval, boolean, integer) to service_role;
grant execute on function public.finish_notification(text, text, text) to service_role;
