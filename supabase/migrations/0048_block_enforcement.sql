-- Make blocking hold against the person who was blocked.
--
-- Two policies asked "has this person blocked me?" with a subquery on
-- public.blocks, but a policy runs with the caller's own rights, and the
-- blocks table lets each member see only the blocks THEY made. So for
-- the blocked member the subquery always came back empty and the check
-- never fired:
--   * profiles select (0005/0011): a blocked member could still read the
--     blocker's profile, though 0005 meant that to be hidden;
--   * connect_requests insert (0004/0025/0029): a blocked member could
--     still send the blocker a request (with or without subjects).
-- Requests the other way (the blocker asking the person they blocked)
-- were already stopped, because that block IS visible to them.
--
-- The fix is a pair of security-definer helpers that answer only about the
-- caller and one other member, so nothing about anyone else's blocks can
-- be read through them. They live in a schema that is not exposed through
-- the API (`private`): a member can use them only by way of the policies,
-- never by calling "has X blocked me?" directly.
--
-- Unchanged on purpose: a member who did the blocking can still read the
-- blocked person's profile (0005: the Blocked list needs the name), the
-- 7-day decline cooldown, admins, and everything else in both policies.
-- Safe to re-run.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- True when `p_other` has blocked the caller.
create or replace function private.has_blocked_me(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks b
    where b.blocker_id = p_other and b.blocked_id = auth.uid()
  );
$$;

-- True when either of the caller and `p_other` has blocked the other.
create or replace function private.blocked_either_way(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = p_other)
       or (b.blocker_id = p_other and b.blocked_id = auth.uid())
  );
$$;

revoke all on function private.has_blocked_me(uuid) from public, anon;
revoke all on function private.blocked_either_way(uuid) from public, anon;
grant execute on function private.has_blocked_me(uuid) to authenticated;
grant execute on function private.blocked_either_way(uuid) to authenticated;

alter policy "Profiles are viewable by authenticated users" on public.profiles
  using (
    id = (select auth.uid())
    or public.is_admin()
    or (
      is_active = true
      and suspended = false
      and not private.has_blocked_me(id)
    )
  );

alter policy "Users can send requests as themselves" on public.connect_requests
  with check (
    (select auth.uid()) = requester_id
    and status = 'pending'
    and public.connect_request_cooldown_clear(recipient_id)
    and not private.blocked_either_way(recipient_id)
  );
