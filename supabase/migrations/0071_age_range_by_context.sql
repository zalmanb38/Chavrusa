-- Server-side hidden age range (ACCOUNT-PRIVACY-01, item 3). Adds a view; changes nothing existing.
-- PARTIAL implementation: this only adds the protected path. Age-range privacy is complete
-- only after the app reads through this view AND 0072 revokes the raw column.
--
-- Today "show age range on profile" off hides the value only in the screens; the raw
-- profiles.age_range is still returned to any member who can read the row. This view
-- is the server-side answer, by context:
--   * the member themself and admins      the real value
--   * an accepted chavrusa                the real value (an existing connection)
--   * everyone else (discovery)           '' when the member hid it, the real value otherwise
-- and applies the same row rules as 0054d, so it is safe to expose to members.
--
-- NOT included, deliberately: revoking SELECT on profiles.age_range. That must wait until
-- Browse filters (lib/browse-filters.ts, lib/suggestions.ts) and the profile dialog read
-- age ranges through this view; until then this file only adds the safe path.
begin;

create or replace view public.profile_age_ranges
with (security_invoker = false)
as
select
  p.id,
  case
    when p.id = (select auth.uid())
      or public.is_admin()
      or not ('age_range' = any (p.hidden_fields))
      or exists (
        select 1 from public.connect_requests cr
        where cr.status = 'accepted'
          and ((cr.requester_id = (select auth.uid()) and cr.recipient_id = p.id)
            or (cr.recipient_id = (select auth.uid()) and cr.requester_id = p.id))
      )
    then p.age_range
    else ''
  end as age_range
from public.profiles p
where p.id = (select auth.uid())
   or public.is_admin()
   or (
     p.is_active = true
     and p.suspended = false
     and not private.has_blocked_me(p.id)
     and (p.is_looking = true or private.has_connection_with(p.id) or private.i_blocked(p.id))
   );

revoke all on public.profile_age_ranges from public, anon;
grant select on public.profile_age_ranges to authenticated;

commit;
