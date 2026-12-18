-- Profile visibility by context (ACCOUNT-PRIVACY-01, item 3).
--
-- Privacy Policy: a profile is visible to other members while the member is looking
-- for a chavrusa. Until now the profiles SELECT policy never looked at is_looking (only
-- the Browse screens filtered on it), so any signed-in 18+ member could read the row of
-- a member who had switched looking OFF. This enforces the promise in the database.
--
--   yourself, admins                  always
--   a stranger (discovery)            only if active, not suspended, has not blocked the
--                                     viewer, AND is looking
--   an existing connection            keeps seeing the profile even if the member stopped
--                                     looking: a pending or accepted request in either
--                                     direction, or an admin-resolved one (the Requests page
--                                     still lists those with the person's name)
-- Declined requests do not keep a profile visible. A member who has blocked you never shows
-- you their profile (blocks win). The reverse stays true on purpose: you can still read the
-- people YOU blocked, because the Blocked list on the Requests page needs them to unblock.
-- Security-definer functions (browse previews, digests, admin RPCs) are unaffected.
begin;
set local lock_timeout = '5s';

create or replace function private.has_connection_with(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.connect_requests cr
    where cr.status in ('pending', 'accepted', 'admin_resolved')
      and ((cr.requester_id = (select auth.uid()) and cr.recipient_id = p_other)
        or (cr.recipient_id = (select auth.uid()) and cr.requester_id = p_other))
  );
$$;

-- True when the caller has blocked p_other (so the Blocked list can still show them).
create or replace function private.i_blocked(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks b
    where b.blocker_id = (select auth.uid()) and b.blocked_id = p_other
  );
$$;

revoke all on function private.has_connection_with(uuid) from public, anon;
revoke all on function private.i_blocked(uuid) from public, anon;
grant execute on function private.i_blocked(uuid) to authenticated;
grant execute on function private.has_connection_with(uuid) to authenticated;

alter policy "Profiles are viewable by authenticated users" on public.profiles
  using (
    id = (select auth.uid())
    or public.is_admin()
    or (
      is_active = true
      and suspended = false
      and not private.has_blocked_me(id)
      and (is_looking = true or private.has_connection_with(id) or private.i_blocked(id))
    )
  );

commit;
