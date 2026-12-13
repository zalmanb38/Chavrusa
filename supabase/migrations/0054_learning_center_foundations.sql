-- 0054: My Learning Center foundations (LC-1): private learning settings and My Shelf.
--
-- PROPOSED, NOT APPLIED. Handed to Zalman for review and for his local Claude Code to apply
-- (AI_COLLABORATION.md). Number 0054 was free on origin/main when written; recheck open PRs.
--
-- What this adds
--   learning_settings  one optional row per member: time zone, where they learn, week start.
--   shelf_items        what a member has saved from the Torah Library: a Sefer, a resource,
--                      a pathway, or a bookmark inside a Sefer. Identity is a text key such as
--                      "work:W0001" (the catalogue is a static file, not in the database).
--
-- Privacy
--   Learning data reveals religious practice. Both tables are readable and writable by the
--   owning member ONLY: no other member, no matter the relationship, and never on `profiles`
--   (which every signed-in member can read). Same shape as notification_preferences.
--   Deleting the account deletes both (on delete cascade).
--   Writes also require that the caller has confirmed 18+ and is not suspended
--   (private.may_interact(), 0050); reads of one's own rows never depend on that.
--
-- Safe to re-run. Reversible by dropping the two tables.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
begin
  if to_regclass('public.profiles') is null
     or to_regprocedure('public.set_updated_at()') is null
     or to_regprocedure('private.may_interact()') is null then
    raise exception 'pre-condition: profiles, set_updated_at() or private.may_interact() missing';
  end if;
end $$;

-- ─── learning_settings ──────────────────────────────────────────────────
-- No row is created at signup; a missing row means the defaults in the app
-- (UTC, diaspora, week starts Sunday).
create table if not exists public.learning_settings (
  id uuid primary key references public.profiles(id) on delete cascade,
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  location text not null default 'diaspora' check (location in ('diaspora', 'israel')),
  week_starts_on text not null default 'sunday' check (week_starts_on in ('sunday', 'monday')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.learning_settings enable row level security;

drop trigger if exists learning_settings_set_updated_at on public.learning_settings;
create trigger learning_settings_set_updated_at
  before update on public.learning_settings
  for each row execute function public.set_updated_at();

revoke all on public.learning_settings from anon, authenticated;
grant select, delete on public.learning_settings to authenticated;
grant insert (id, timezone, location, week_starts_on) on public.learning_settings to authenticated;
grant update (timezone, location, week_starts_on) on public.learning_settings to authenticated;

drop policy if exists "Members read their own learning settings" on public.learning_settings;
create policy "Members read their own learning settings"
  on public.learning_settings for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Members create their own learning settings" on public.learning_settings;
create policy "Members create their own learning settings"
  on public.learning_settings for insert to authenticated
  with check ((select auth.uid()) = id and (select private.may_interact()));

drop policy if exists "Members change their own learning settings" on public.learning_settings;
create policy "Members change their own learning settings"
  on public.learning_settings for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id and (select private.may_interact()));

drop policy if exists "Members delete their own learning settings" on public.learning_settings;
create policy "Members delete their own learning settings"
  on public.learning_settings for delete to authenticated
  using ((select auth.uid()) = id);

-- ─── shelf_items ────────────────────────────────────────────────────────
create table if not exists public.shelf_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- Shape only. The server checks the key against the catalogue on every write.
  item_key text not null check (
    item_key ~ '^(work:W[0-9]{4}|resource:R[0-9]{4}|pathway:[A-Za-z0-9-]{1,40}|ref:W[0-9]{4}@(?:[1-9][0-9]{0,2}[ab]|[1-9][0-9]{0,2}(?::[1-9][0-9]{0,2}){0,2}))$'
  ),
  kind text generated always as (split_part(item_key, ':', 1)) stored,
  status text not null default 'saved' check (status in ('saved', 'learning', 'done')),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shelf_items_unique_key unique (user_id, item_key)
);

create index if not exists shelf_items_user_recent
  on public.shelf_items (user_id, updated_at desc);

alter table public.shelf_items enable row level security;

drop trigger if exists shelf_items_set_updated_at on public.shelf_items;
create trigger shelf_items_set_updated_at
  before update on public.shelf_items
  for each row execute function public.set_updated_at();

-- A shelf holds at most 500 items. The lock makes two simultaneous inserts
-- count one after the other. Invoker rights: the count sees only the
-- caller's own rows, which is exactly the rows being capped.
create or replace function public.enforce_shelf_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 54));
  if (select count(*) from public.shelf_items where user_id = new.user_id) >= 500 then
    raise exception 'shelf_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists shelf_items_limit on public.shelf_items;
create trigger shelf_items_limit
  before insert on public.shelf_items
  for each row execute function public.enforce_shelf_limit();

revoke all on public.shelf_items from anon, authenticated;
grant select, delete on public.shelf_items to authenticated;
grant insert (user_id, item_key, status, note) on public.shelf_items to authenticated;
grant update (status, note) on public.shelf_items to authenticated;

drop policy if exists "Members read their own shelf" on public.shelf_items;
create policy "Members read their own shelf"
  on public.shelf_items for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Members add to their own shelf" on public.shelf_items;
create policy "Members add to their own shelf"
  on public.shelf_items for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.may_interact()));

drop policy if exists "Members change their own shelf" on public.shelf_items;
create policy "Members change their own shelf"
  on public.shelf_items for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (select private.may_interact()));

drop policy if exists "Members remove from their own shelf" on public.shelf_items;
create policy "Members remove from their own shelf"
  on public.shelf_items for delete to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.learning_settings is
  'Private per-member learning settings (My Learning Center). Owner-only; never exposed to other members.';
comment on table public.shelf_items is
  'A member''s saved Library items and bookmarks. Owner-only; item_key points into the static Library catalogue.';

commit;
