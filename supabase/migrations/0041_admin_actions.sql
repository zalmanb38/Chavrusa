-- ─── a log of what admins do to accounts ────────────────────────────────
-- Editing someone else's profile and deleting their login are the two
-- admin powers that change a member's own record rather than a flag on
-- it, so from here on every such action leaves a row saying who did it,
-- to whom, and when.
--
-- target_id deliberately carries no foreign key. The whole point of the
-- deletion entry is that it outlives the account it describes; a
-- reference to public.profiles would cascade the evidence away with the
-- member. target_label holds the display name as it stood at the time,
-- for the same reason — after the delete there is nothing left to join
-- to. No email and no contact details are recorded: the log answers
-- "who did what", not "who was it", and keeping personal data past the
-- deletion that was meant to remove it would undo the deletion.
--
-- admin_id does reference profiles, with on delete set null: an admin
-- leaving should not erase the trail, only the name on it.

create table if not exists public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_id uuid,
  target_label text not null default '',
  detail text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists admin_actions_target_idx
  on public.admin_actions (target_id, created_at desc);

create index if not exists admin_actions_created_idx
  on public.admin_actions (created_at desc);

alter table public.admin_actions enable row level security;

-- Readable by admins, writable by nobody through the API. Every row is
-- written by the service role from our own admin routes, which is the
-- only way a log entry can be trusted to describe what actually
-- happened — an insert policy would let the record be written by hand.
drop policy if exists "admins read the action log" on public.admin_actions;
create policy "admins read the action log"
  on public.admin_actions
  for select
  to authenticated
  using (public.is_admin());
