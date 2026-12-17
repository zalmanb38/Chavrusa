-- FINAL (release 2026-12-17). Not applied until the owner's local Claude Code runs it. Number 0054 confirmed against main (ends 0053) and open PRs (none add migrations).
-- Apply only through the owner's local Claude Code, and BEFORE the app change
-- merges: the app fails
-- closed (sends nothing, answers 503) while these functions are missing.
--
-- Durable, atomic, token-owned claims for one-shot notifications (activity
-- emails and texts, report alerts).
--
-- Ownership: every successful claim returns a fresh random token; only the
-- holder of the current token can finish or release it. A worker that was
-- replaced (its claim was re-taken after it stalled) cannot overwrite the
-- newer claim.
--
-- Outcomes of a send, as reported by the app:
--   sent       delivered.                                   final
--   skipped    nothing to send (preferences, no address).   final
--   failed     the provider REFUSED it; confirmed not sent. final, no retry
--   released   confirmed NOT dispatched and safe to retry   retryable
--              (no key yet, rate limited).
--   unknown    AMBIGUOUS (timeout, network error, 5xx): it may have been
--              delivered. Never resent automatically; goes to human review.
-- Interrupted claims (worker died before reporting): member-facing kinds
-- are never retried (a duplicate text costs money): status `unknown`, human
-- review. Admin kinds may re-take once the claim is stale.
-- Retries are bounded across ALL attempts by `attempts` <= p_max_attempts,
-- whether the earlier attempt was interrupted or released. Exhausted claims
-- become status `exhausted`, and join the review queue.
--
-- Human review: view public.notification_review_queue (service role: used
-- by the daily admin digest) and admin_notification_review_queue() /
-- admin_resolve_notification() for signed-in admins (uses public.is_admin()).
--
-- Freshness is judged on the database clock from the row's own timestamp
-- (which the database owns), so a future timestamp is `stale`, never fresh.

create table if not exists public.notification_claims (
  key         text primary key,
  kind        text not null,
  status      text not null default 'claimed'
              check (status in ('claimed','sent','skipped','failed','released','unknown','exhausted','reviewed')),
  token       uuid not null default gen_random_uuid(),
  attempts    integer not null default 1,
  claimed_at  timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  detail      text,
  reviewed_at timestamptz,
  reviewed_by uuid
);

alter table public.notification_claims enable row level security;
revoke all on public.notification_claims from public, anon, authenticated;
-- No policies: only the service role (which bypasses RLS) can touch it.

drop function if exists public.claim_notification(text, text, timestamptz, interval, interval, boolean, integer);

create or replace function public.claim_notification(
  p_key               text,
  p_kind              text,
  p_written_at        timestamptz,
  p_window            interval default interval '10 minutes',
  p_stale_after       interval default interval '2 minutes',
  p_retry_interrupted boolean  default false,
  p_max_attempts      integer  default 3
)
returns table (outcome text, token uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token uuid;
begin
  -- Stale, missing or future-dated events never qualify as fresh.
  if p_written_at is null
     or p_written_at > clock_timestamp()
     or clock_timestamp() - p_written_at > p_window then
    return query select 'stale'::text, null::uuid;
    return;
  end if;

  -- The unique key makes this atomic across any number of workers.
  insert into public.notification_claims as c (key, kind)
  values (p_key, p_kind)
  on conflict (key) do nothing
  returning c.token into v_token;
  if v_token is not null then
    return query select 'claimed'::text, v_token;
    return;
  end if;

  -- Re-take: one UPDATE, so exactly one concurrent caller can win it.
  --  * a released claim (confirmed not dispatched) may be tried again;
  --  * an interrupted claim only for kinds that opt in.
  update public.notification_claims as c
     set token = gen_random_uuid(),
         status = 'claimed',
         attempts = c.attempts + 1,
         claimed_at = clock_timestamp(),
         finished_at = null,
         detail = case when c.status = 'released' then 'retried after confirmed non-dispatch'
                       else 'interrupted claim re-taken' end
   where c.key = p_key
     and c.attempts < p_max_attempts
     and (c.status = 'released'
          or (p_retry_interrupted
              and c.status = 'claimed'
              and c.claimed_at < clock_timestamp() - p_stale_after))
  returning c.token into v_token;
  if v_token is not null then
    return query select 'claimed'::text, v_token;
    return;
  end if;

  -- Not retakeable. Make the reason visible to a human, once.
  update public.notification_claims as c
     set status = case when c.status = 'claimed' and not p_retry_interrupted then 'unknown'
                       else 'exhausted' end,
         finished_at = clock_timestamp(),
         detail = case when c.status = 'claimed' and not p_retry_interrupted
                       then 'interrupted before finishing; not resent'
                       else 'attempts exhausted' end
   where c.key = p_key
     and ((c.status = 'claimed' and c.claimed_at < clock_timestamp() - p_stale_after)
          or (c.status = 'released' and c.attempts >= p_max_attempts));

  return query select 'duplicate'::text, null::uuid;
end;
$$;

drop function if exists public.finish_notification(text, text, text);

create or replace function public.finish_notification(
  p_key    text,
  p_token  uuid,
  p_status text,
  p_detail text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('sent', 'skipped', 'failed', 'released', 'unknown') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  -- Only the holder of the CURRENT token, and only while still claimed.
  update public.notification_claims as c
     set status = p_status,
         finished_at = clock_timestamp(),
         detail = left(p_detail, 300)
   where c.key = p_key
     and c.token = p_token
     and c.status = 'claimed';
  return found;
end;
$$;

-- The independent human-review queue: ambiguous deliveries, interrupted or
-- exhausted claims, and claims still open after the stale threshold.
create or replace view public.notification_review_queue as
  select key, kind, status, attempts, claimed_at, finished_at, detail
    from public.notification_claims
   where status in ('unknown', 'exhausted')
      or (status = 'claimed' and claimed_at < clock_timestamp() - interval '2 minutes');

create or replace function public.admin_notification_review_queue()
returns table (key text, kind text, status text, attempts integer,
               claimed_at timestamptz, finished_at timestamptz, detail text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  return query
    select q.key, q.kind, q.status, q.attempts, q.claimed_at, q.finished_at, q.detail
      from public.notification_review_queue q
     order by q.claimed_at desc;
end;
$$;

create or replace function public.admin_resolve_notification(p_key text, p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  update public.notification_claims as c
     set status = 'reviewed',
         reviewed_at = clock_timestamp(),
         reviewed_by = auth.uid(),
         detail = left(coalesce(p_note, c.detail), 300)
   where c.key = p_key and c.status in ('unknown', 'exhausted', 'claimed');
  return found;
end;
$$;

revoke all on public.notification_review_queue from public, anon, authenticated;
grant select on public.notification_review_queue to service_role;

revoke all on function public.claim_notification(text, text, timestamptz, interval, interval, boolean, integer) from public, anon, authenticated;
revoke all on function public.finish_notification(text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_notification_review_queue() from public, anon;
revoke all on function public.admin_resolve_notification(text, text) from public, anon;
grant execute on function public.claim_notification(text, text, timestamptz, interval, interval, boolean, integer) to service_role;
grant execute on function public.finish_notification(text, uuid, text, text) to service_role;
grant execute on function public.admin_notification_review_queue() to authenticated;
grant execute on function public.admin_resolve_notification(text, text) to authenticated;
