-- 0050: database enforcement for 18+ confirmation and suspension.
--
-- Apply AFTER the app change that adds the /confirm-age screen is live, so
-- that an existing member who has not confirmed yet is shown the screen
-- rather than meeting these refusals first. Needs 0047, 0048 and 0049.
--
-- What it does, in one rule: a member may only reach other members while
-- they have confirmed they are 18+ (0049) and are not suspended, and
-- nobody may reach a suspended member through an existing connection.
-- Admins are exempt, so the admin pages keep working.
--
-- Every policy here is RESTRICTIVE. A restrictive policy is ANDed with
-- the permissive ones, so it can only take access away: none of the
-- existing policies (including 0048's block rules and 0047's subject
-- trigger) is altered, and dropping these restores today's behaviour
-- exactly. See the rollback at the end.
--
-- Deliberately left open, for safety and for leaving: reading your own
-- profile, contacts, photo and requests; reports and blocks; deleting your
-- account or a resolved request; marking messages read; reading existing
-- message threads and sessions; declining a request; cancelling a
-- session. The Contact form, unsubscribe and unmatching run through the
-- service role and are not affected.
--
-- Unconfirmed existing members are not treated as suspended: other members
-- can still see them and send them requests during the transition
-- (Zalman, 4 Dec 2026). Their own actions wait for the one-time screen.
--
-- Safe to re-run.

-- ─── helpers ────────────────────────────────────────────────────────────

-- True when `p_user` is suspended. False for a missing profile.
create or replace function private.is_suspended(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.suspended from public.profiles p where p.id = p_user),
    false
  );
$$;

-- True when the caller may act toward other members.
create or replace function private.may_interact()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.age_confirmed() and not private.is_suspended(auth.uid());
$$;

-- True when either side of a connect request is suspended.
create or replace function private.request_has_suspended_party(p_request uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.connect_requests cr
    join public.profiles p on p.id in (cr.requester_id, cr.recipient_id)
    where cr.id = p_request
      and p.suspended
  );
$$;

revoke all on function private.is_suspended(uuid) from public, anon;
revoke all on function private.may_interact() from public, anon;
revoke all on function private.request_has_suspended_party(uuid) from public, anon;
grant execute on function private.is_suspended(uuid) to authenticated;
grant execute on function private.may_interact() to authenticated;
grant execute on function private.request_has_suspended_party(uuid) to authenticated;

-- ─── profiles ───────────────────────────────────────────────────────────
-- Seeing other members, and writing your own profile (save_profile runs
-- as the caller, so it is covered). A new account therefore cannot build
-- a listed profile without confirming.

drop policy if exists "Age gate: read other profiles" on public.profiles;
create policy "Age gate: read other profiles"
  on public.profiles as restrictive for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_admin())
    or (select private.may_interact())
  );

drop policy if exists "Age gate: create own profile" on public.profiles;
create policy "Age gate: create own profile"
  on public.profiles as restrictive for insert
  to authenticated
  with check ((select public.is_admin()) or (select private.may_interact()));

drop policy if exists "Age gate: edit profile" on public.profiles;
create policy "Age gate: edit profile"
  on public.profiles as restrictive for update
  to authenticated
  using (true)
  with check ((select public.is_admin()) or (select private.may_interact()));

-- ─── contact details, full names, photos of others ──────────────────────
-- Both directions: a suspended or unconfirmed viewer reads nobody else's,
-- and nobody reads a suspended member's.

drop policy if exists "Age gate: read other contact details" on public.profile_contacts;
create policy "Age gate: read other contact details"
  on public.profile_contacts as restrictive for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_admin())
    or ((select private.may_interact()) and not private.is_suspended(id))
  );

drop policy if exists "Age gate: read other full names" on public.profile_names;
create policy "Age gate: read other full names"
  on public.profile_names as restrictive for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_admin())
    or ((select private.may_interact()) and not private.is_suspended(id))
  );

drop policy if exists "Age gate: read other photos" on public.profile_photos;
create policy "Age gate: read other photos"
  on public.profile_photos as restrictive for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_admin())
    or ((select private.may_interact()) and not private.is_suspended(id))
  );

-- ─── connect requests ───────────────────────────────────────────────────
-- Sending, with or without subjects: the sender must be confirmed and not
-- suspended. 0047 already refuses a suspended or inactive recipient; the
-- recipient check here keeps that true even if 0047 is ever rewritten.

drop policy if exists "Age gate: send requests" on public.connect_requests;
create policy "Age gate: send requests"
  on public.connect_requests as restrictive for insert
  to authenticated
  with check (
    (select private.may_interact())
    and not private.is_suspended(recipient_id)
  );

-- Accepting needs both sides in good standing. Declining stays open, so a
-- member can always turn a request down.
drop policy if exists "Age gate: accept requests" on public.connect_requests;
create policy "Age gate: accept requests"
  on public.connect_requests as restrictive for update
  to authenticated
  using (true)
  with check (
    status <> 'accepted'
    or (select public.is_admin())
    or (
      (select private.may_interact())
      and not private.is_suspended(requester_id)
      and not private.is_suspended(recipient_id)
    )
  );

-- ─── messages ───────────────────────────────────────────────────────────
-- Sending in an existing thread, either direction. Reading the history and
-- marking it read stay open.

drop policy if exists "Age gate: send messages" on public.messages;
create policy "Age gate: send messages"
  on public.messages as restrictive for insert
  to authenticated
  with check (
    (select private.may_interact())
    and not private.request_has_suspended_party(connect_request_id)
  );

-- ─── learning sessions ──────────────────────────────────────────────────
-- Proposing or confirming a time, either direction. Cancelling stays open:
-- calling off a meeting is a safety action.

drop policy if exists "Age gate: propose sessions" on public.study_sessions;
create policy "Age gate: propose sessions"
  on public.study_sessions as restrictive for insert
  to authenticated
  with check (
    (select private.may_interact())
    and not private.request_has_suspended_party(connect_request_id)
  );

drop policy if exists "Age gate: change sessions" on public.study_sessions;
create policy "Age gate: change sessions"
  on public.study_sessions as restrictive for update
  to authenticated
  using (true)
  with check (
    status = 'cancelled'
    or (select public.is_admin())
    or (
      (select private.may_interact())
      and not private.request_has_suspended_party(connect_request_id)
    )
  );

-- ─── rollback ───────────────────────────────────────────────────────────
-- Removes every rule above and restores today's behaviour; touches no data.
--
--   drop policy if exists "Age gate: read other profiles" on public.profiles;
--   drop policy if exists "Age gate: create own profile" on public.profiles;
--   drop policy if exists "Age gate: edit profile" on public.profiles;
--   drop policy if exists "Age gate: read other contact details" on public.profile_contacts;
--   drop policy if exists "Age gate: read other full names" on public.profile_names;
--   drop policy if exists "Age gate: read other photos" on public.profile_photos;
--   drop policy if exists "Age gate: send requests" on public.connect_requests;
--   drop policy if exists "Age gate: accept requests" on public.connect_requests;
--   drop policy if exists "Age gate: send messages" on public.messages;
--   drop policy if exists "Age gate: propose sessions" on public.study_sessions;
--   drop policy if exists "Age gate: change sessions" on public.study_sessions;
