-- Migration 0069. APPLIED to production 2026-12-18 (after verified backup 2026-12-17_221612).
-- Decision (Zalman, 2026-12-18): the ordinary administrator action log must not keep the name of a
-- member who has been deleted. The audit event, its time, the acting admin and the action stay;
-- only the target_label (a display name) is blanked. Safety evidence is kept separately under the
-- restricted retention policy (reports, report_evidence), not here.
--  * New entries: an "account_deleted" entry, or any entry whose target no longer exists, is stored
--    with an empty label.
--  * A member being deleted: every earlier entry about them has its label blanked first.
--  * Existing entries: labels of already-deleted members are blanked now (2 rows at the time of writing).
begin;
set local lock_timeout = '5s';

create or replace function private.admin_actions_label_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.action = 'account_deleted'
     or not exists (select 1 from public.profiles p where p.id = new.target_id) then
    new.target_label := '';
  end if;
  return new;
end;
$$;
revoke all on function private.admin_actions_label_guard() from public, anon, authenticated;
drop trigger if exists admin_actions_label_guard on public.admin_actions;
create trigger admin_actions_label_guard
  before insert on public.admin_actions
  for each row execute function private.admin_actions_label_guard();

create or replace function private.blank_admin_log_labels_on_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.admin_actions set target_label = '' where target_id = old.id and target_label <> '';
  return old;
end;
$$;
revoke all on function private.blank_admin_log_labels_on_leave() from public, anon, authenticated;
drop trigger if exists blank_admin_log_labels_before_profile_delete on public.profiles;
create trigger blank_admin_log_labels_before_profile_delete
  before delete on public.profiles
  for each row execute function private.blank_admin_log_labels_on_leave();

update public.admin_actions
   set target_label = ''
 where target_label <> ''
   and (action = 'account_deleted'
        or not exists (select 1 from public.profiles p where p.id = admin_actions.target_id));

commit;
