-- 0064: My Learning Center foundations (LC-1): private learning settings and My Shelf.
--
-- PROPOSED, NOT APPLIED. Handed to Zalman for review and for his local Claude Code to apply
-- (AI_COLLABORATION.md). Renumbered from 0054 to 0064: 0054-0062 belong to the release set and 0063 to recurring sedarim; 0054 was free on origin/main when written (rechecked against d8375c7);
-- recheck open PRs before applying. Applying this migration does NOT switch the feature on: the database gate
-- below ships CLOSED, and the application flag LEARNING_CENTER stays unset until both are separately approved.
--
-- What this adds
--   learning_settings  one optional row per member: time zone, where they learn, week start.
--   shelf_items        what a member has saved from the Torah Library: a Sefer, a resource, a pathway, or a
--                      bookmark inside a Sefer. Identity is a text key such as "work:W0001" (the catalogue is a
--                      static file, not in the database), so no catalogue size is assumed anywhere in the database.
--   private.feature_flags + private.learning_center_enabled()
--                      the fail-closed database gate (see "The gate").
--   public.learning_shelf_add / learning_shelf_update / learning_settings_save
--                      the only way a member can create or change learning data (see "Writes").
--   public.learning_export / learning_delete_all
--                      the member's own data rights, always available to the owner (see "Data rights").
--
-- Privacy
--   Learning data reveals religious practice. Both tables are readable by the owning member ONLY: no other
--   member, no matter the relationship, and never on `profiles` (which every signed-in member can read).
--   Deleting the account deletes both (on delete cascade). Site operators with database access can technically
--   read any table; that operational access is outside what row-level security can restrict and is described in
--   the proposed privacy wording, not denied here.
--
-- The gate (fail closed)
--   private.learning_center_enabled() is true only when private.feature_flags has a 'learning_center' row with
--   enabled = true. A missing row means FALSE. The migration inserts the row with enabled = false. Turning it
--   on is a separate, deliberate statement (see the end of this file), never part of this migration. While the
--   gate is closed no member, however they call Supabase directly, can create or change learning data.
--
-- Writes
--   Members have NO direct insert or update privilege on either table. They call the three functions below
--   (SECURITY DEFINER, empty search_path), which check, in order: signed in; gate open; the caller may interact
--   (18+ confirmed and not suspended, private.may_interact(), 0050); then validate every argument (key shape,
--   status, note length and control characters, time zone against the real zone list, enumerations) and cap the
--   shelf at 500 under a per-member lock so simultaneous calls count one after another. Adding the same key twice
--   is a no-op that returns the existing row (idempotent). Table constraints repeat the shape rules, so a write
--   from any other path (a service-role job, a future function) cannot store a malformed row either.
--   What the database cannot know is whether a key still exists in the Library catalogue; the application checks
--   that on every write. A direct caller can therefore store any WELL-FORMED key, but only on their own shelf,
--   only while the gate is open, and only up to 500.
--
-- Data rights (not gated, owner only)
--   learning_export() returns the caller's settings and shelf as one JSON snapshot. learning_delete_all() deletes
--   both in a single transaction (atomic: all or nothing). Both work while the gate is closed, for a suspended
--   member and for one who has not confirmed 18+: reading and erasing your own data never depends on that.
--   Direct select and delete on the two tables stay available to the owner through row-level security.
--
-- Safe to re-run. Reversible by dropping the functions, the two tables and the flag table.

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

-- ─── The database gate ──────────────────────────────────────────────────
create table if not exists private.feature_flags (
  name text primary key check (name ~ '^[a-z][a-z0-9_]{0,39}$'),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
revoke all on private.feature_flags from public, anon, authenticated;

-- Ships closed. `do nothing` so re-running never closes or opens an already-chosen state.
insert into private.feature_flags (name, enabled) values ('learning_center', false)
  on conflict (name) do nothing;

create or replace function private.learning_center_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select f.enabled from private.feature_flags f where f.name = 'learning_center'), false)
$$;
revoke all on function private.learning_center_enabled() from public, anon, authenticated;

-- ─── Shared validation (immutable, no table access) ─────────────────────
create or replace function private.learning_key_ok(p_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_key is not null
     and p_key ~ '^(work:W[0-9]{4,8}|resource:(?:R[0-9]{4,8}(?:-[A-Z0-9]{1,8})?|I[0-9]{2,6})|pathway:[A-Za-z0-9-]{1,40}|ref:W[0-9]{4,8}@(?:[1-9][0-9]{0,2}[ab]|[1-9][0-9]{0,2}(?::[1-9][0-9]{0,2}){0,2}))$'
$$;

-- Notes are plain text: up to 500 characters, no control characters other than line breaks and tabs.
create or replace function private.learning_note_ok(p_note text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_note is not null
     and char_length(p_note) <= 500
     and p_note !~ E'[\\x01-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]'
$$;
revoke all on function private.learning_key_ok(text), private.learning_note_ok(text) from public, anon, authenticated;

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

-- Read and delete only. No insert or update grant: writes go through learning_settings_save().
revoke all on public.learning_settings from anon, authenticated;
grant select, delete on public.learning_settings to authenticated;

drop policy if exists "Members read their own learning settings" on public.learning_settings;
create policy "Members read their own learning settings"
  on public.learning_settings for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Members delete their own learning settings" on public.learning_settings;
create policy "Members delete their own learning settings"
  on public.learning_settings for delete to authenticated
  using ((select auth.uid()) = id);

-- ─── shelf_items ────────────────────────────────────────────────────────
create table if not exists public.shelf_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- Shape only (canonical forms: no leading zeros, lower-case amud). The application checks the key against the
  -- catalogue on every write; no catalogue size or ID range is assumed here.
  item_key text not null check (
    item_key ~ '^(work:W[0-9]{4,8}|resource:(?:R[0-9]{4,8}(?:-[A-Z0-9]{1,8})?|I[0-9]{2,6})|pathway:[A-Za-z0-9-]{1,40}|ref:W[0-9]{4,8}@(?:[1-9][0-9]{0,2}[ab]|[1-9][0-9]{0,2}(?::[1-9][0-9]{0,2}){0,2}))$'
  ),
  kind text generated always as (split_part(item_key, ':', 1)) stored,
  status text not null default 'saved' check (status in ('saved', 'learning', 'done')),
  note text not null default '' check (char_length(note) <= 500 and note !~ E'[\\x01-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]'),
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

-- A shelf holds at most 500 items, whoever inserts. The lock makes two simultaneous inserts count one after the
-- other. The count sees every row of that member (the SECURITY DEFINER writer and the service role bypass
-- row-level security), which is exactly the set being capped.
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

-- Read and delete only. No insert or update grant: writes go through the functions below.
revoke all on public.shelf_items from anon, authenticated;
grant select, delete on public.shelf_items to authenticated;

drop policy if exists "Members read their own shelf" on public.shelf_items;
create policy "Members read their own shelf"
  on public.shelf_items for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Members remove from their own shelf" on public.shelf_items;
create policy "Members remove from their own shelf"
  on public.shelf_items for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ─── Writes: the only door ──────────────────────────────────────────────
-- Error messages are fixed codes and never contain member content.

create or replace function public.learning_shelf_add(p_key text, p_status text default 'saved', p_note text default '')
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
  v_new boolean := false;
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '28000'; end if;
  if not private.learning_center_enabled() then raise exception 'learning_disabled' using errcode = 'P0001'; end if;
  if not (select private.may_interact()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.learning_key_ok(p_key) then raise exception 'bad_key' using errcode = 'P0001'; end if;
  if p_status is null or p_status not in ('saved', 'learning', 'done') then raise exception 'bad_status' using errcode = 'P0001'; end if;
  if not private.learning_note_ok(coalesce(p_note, '')) then raise exception 'bad_note' using errcode = 'P0001'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 54));
  select s.id into v_id from public.shelf_items s where s.user_id = v_uid and s.item_key = p_key;
  if v_id is null then
    if (select count(*) from public.shelf_items s where s.user_id = v_uid) >= 500 then
      raise exception 'shelf_full' using errcode = 'P0001';
    end if;
    insert into public.shelf_items (user_id, item_key, status, note)
      values (v_uid, p_key, p_status, coalesce(p_note, ''))
      returning id into v_id;
    v_new := true;
  end if;
  return jsonb_build_object('id', v_id, 'created', v_new);
end;
$$;

create or replace function public.learning_shelf_update(p_id uuid, p_status text default null, p_note text default null)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_rows integer;
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '28000'; end if;
  if not private.learning_center_enabled() then raise exception 'learning_disabled' using errcode = 'P0001'; end if;
  if not (select private.may_interact()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_id is null or (p_status is null and p_note is null) then raise exception 'bad_request' using errcode = 'P0001'; end if;
  if p_status is not null and p_status not in ('saved', 'learning', 'done') then raise exception 'bad_status' using errcode = 'P0001'; end if;
  if p_note is not null and not private.learning_note_ok(p_note) then raise exception 'bad_note' using errcode = 'P0001'; end if;

  -- Same per-member lock as add and delete-all: every write by one member happens one after another, so a
  -- delete-all is a clean barrier (nothing it overlaps with can leave a half-deleted or half-updated state).
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 54));
  update public.shelf_items s
     set status = coalesce(p_status, s.status), note = coalesce(p_note, s.note)
   where s.id = p_id and s.user_id = v_uid;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

create or replace function public.learning_settings_save(p_timezone text, p_location text, p_week_starts_on text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '28000'; end if;
  if not private.learning_center_enabled() then raise exception 'learning_disabled' using errcode = 'P0001'; end if;
  if not (select private.may_interact()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_timezone is null or char_length(p_timezone) not between 1 and 64
     or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_timezone) then
    raise exception 'bad_timezone' using errcode = 'P0001';
  end if;
  if p_location is null or p_location not in ('diaspora', 'israel') then raise exception 'bad_location' using errcode = 'P0001'; end if;
  if p_week_starts_on is null or p_week_starts_on not in ('sunday', 'monday') then raise exception 'bad_week' using errcode = 'P0001'; end if;

  -- One member's writes are serialized (see learning_shelf_update); two saves race to a single, whole, valid row,
  -- and a save can never reappear half-way through a delete-all.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 54));
  insert into public.learning_settings (id, timezone, location, week_starts_on)
    values (v_uid, p_timezone, p_location, p_week_starts_on)
  on conflict (id) do update
    set timezone = excluded.timezone, location = excluded.location, week_starts_on = excluded.week_starts_on;
end;
$$;

-- ─── Data rights: always the owner's, never gated ───────────────────────
-- Export: one consistent snapshot, run with the caller's own rights (row-level security applies). Any failure
-- propagates as an error; it never degrades to an empty result.
create or replace function public.learning_export()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '28000'; end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(x) from (select ls.timezone, ls.location, ls.week_starts_on from public.learning_settings ls where ls.id = v_uid) x),
    'items', coalesce((
      select jsonb_agg(to_jsonb(y) order by y.updated_at desc)
      from (select s.item_key, s.kind, s.status, s.note, s.created_at, s.updated_at from public.shelf_items s where s.user_id = v_uid) y
    ), '[]'::jsonb)
  );
end;
$$;

-- Delete everything the Learning Center holds for the caller, in one transaction: both deletes happen or neither.
create or replace function public.learning_delete_all()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_items integer;
  v_settings integer;
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 54));
  delete from public.shelf_items where user_id = v_uid;
  get diagnostics v_items = row_count;
  delete from public.learning_settings where id = v_uid;
  get diagnostics v_settings = row_count;
  return jsonb_build_object('items', v_items, 'settings', v_settings);
end;
$$;

-- Functions are executable by PUBLIC unless taken back: allow signed-in members only.
revoke all on function public.learning_shelf_add(text, text, text), public.learning_shelf_update(uuid, text, text),
  public.learning_settings_save(text, text, text), public.learning_export(), public.learning_delete_all()
  from public, anon;
grant execute on function public.learning_shelf_add(text, text, text), public.learning_shelf_update(uuid, text, text),
  public.learning_settings_save(text, text, text), public.learning_export(), public.learning_delete_all()
  to authenticated;

comment on table public.learning_settings is
  'Private per-member learning settings (My Learning Center). Owner-only reads; writes only through learning_settings_save().';
comment on table public.shelf_items is
  'A member''s saved Library items and bookmarks. Owner-only reads; writes only through learning_shelf_add/update(); item_key points into the static Library catalogue.';
comment on table private.feature_flags is
  'Fail-closed switches. learning_center ships FALSE; changed only by a separately approved statement.';

commit;

-- ─── Activation (NOT part of this migration; run only when approved) ────
--   update private.feature_flags set enabled = true, updated_at = now() where name = 'learning_center';
-- Close it again at any time with enabled = false: members keep read, export and delete.
