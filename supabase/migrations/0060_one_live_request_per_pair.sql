-- Migration 0060 (release 2026-12-17).
--
-- One live relationship per pair, enforced atomically.
--
-- 0025's connect_requests_live_pair_idx stops a second live request in the
-- SAME direction. Nothing stops A to B pending alongside B to A pending, and
-- once both are accepted the pair has two matches and two message threads.
--
-- A unique index on the unordered pair, limited to live rows (pending or
-- accepted), is the invariant itself, and Postgres checks it atomically:
--   * two simultaneous opposite-direction inserts: the second waits for the
--     first to commit, then fails with unique_violation (23505), so exactly
--     one wins; a trigger's "does a reverse row exist?" check cannot do this
--     under READ COMMITTED because neither transaction sees the other;
--   * status transitions are covered too: declined or admin_resolved back to
--     pending or accepted (an admin edit or a repair script) is refused while
--     the opposite direction is live, and two accepts racing is refused;
--   * declined and admin_resolved rows are not live, so the 7-day cooldown,
--     "the declining member may ask at once" and ending a match (the row is
--     deleted) behave exactly as before.
-- The application already treats 23505 on a request as "something already
-- exists between you" and looks the real state up.
--
-- PREEXISTING DUPLICATES. Nothing here deletes or edits a request row. If any
-- pair already has two live rows (pending/accepted, either direction), the
-- guard below aborts the whole migration with the list, before the index is
-- touched, and the database is left exactly as it was. A person then decides
-- per pair which row stays (messages hang off the row, so removing one
-- removes its thread) and re-runs. The same audit, read-only:
--   select least(requester_id, recipient_id) a, greatest(requester_id, recipient_id) b,
--          array_agg(id order by created_at) ids, array_agg(status order by created_at) statuses
--   from public.connect_requests
--   where status in ('pending', 'accepted')
--   group by 1, 2 having count(*) > 1;
--
-- Rollback: drop index public.connect_requests_one_live_pair_idx;
-- Safe to re-run.

do $$
declare
  pairs text;
begin
  select string_agg(format('%s / %s: %s', a, b, ids), E'\n')
    into pairs
  from (
    select least(requester_id, recipient_id) a, greatest(requester_id, recipient_id) b,
           string_agg(id::text || ' (' || status || ')', ', ' order by created_at) ids
    from public.connect_requests
    where status in ('pending', 'accepted')
    group by 1, 2
    having count(*) > 1
  ) d;

  if pairs is not null then
    raise exception using
      message = 'Pairs with more than one live connect request exist; resolve them by hand first (nothing was changed)',
      detail = pairs,
      errcode = '23505';
  end if;
end $$;

create unique index if not exists connect_requests_one_live_pair_idx
  on public.connect_requests (
    (least(requester_id, recipient_id)),
    (greatest(requester_id, recipient_id))
  )
  where status in ('pending', 'accepted');
