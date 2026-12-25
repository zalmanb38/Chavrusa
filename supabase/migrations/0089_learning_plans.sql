-- 0089 (number chosen 25 Dec 2026 against release-next, which ends at 0086 with 0087 proposed and 0088 held; re-check before applying) —
-- My Learning Center: personal learning plans (LC-PLAN-01). PROPOSED, NOT APPLIED. Do not run without Zalman's approval.
--
-- What it adds
--   learning_plans        a member's plan: title, subject, level, language, format, sessions a week, minutes a session,
--                         goal, start date, status (active / paused / archived).
--   learning_plan_items   the plan's ordered tasks: each is a Library key (work, resource, pathway or ref) with an optional note
--                         and a completion time. The weekly schedule is NOT stored: it is computed from the order, the sessions a
--                         week and the start date, so reordering or pausing never leaves stale dates.
--
-- Same architecture as the shelf (0064): owner-only reads and deletes through row-level security, no insert or update grant,
-- every write through a SECURITY DEFINER function that checks the feature gate, the member's standing, validation and the caps,
-- one per-member advisory lock (the same lock as every Learning Center write, so delete-all is a clean barrier), fixed error codes
-- that never echo what the member wrote. The Library is a static catalogue outside the database, so the server checks that each
-- key exists today; the database checks its shape (private.learning_key_ok from 0064).
--
-- Limits: 12 plans per member, one ACTIVE plan at a time, 60 tasks per plan, sessions a week 1-14, minutes a session 5-240,
-- notes 500 characters, title 80, goal 200.
--
-- Data rights: learning_export() now includes the plans and their tasks; learning_delete_all() removes them in the same
-- transaction (both are re-declared; earlier behaviour is unchanged). Deleting an account cascades.
--
-- Safe to re-run. Reversible: drop function learning_plan_save, learning_plan_set_status, learning_plan_set_done; drop table
-- learning_plan_items, learning_plans; re-apply the 0076 definitions of learning_export and learning_delete_all.

-- Activation (coordinated, separate owner approval after this migration is applied):
--   1. update private.feature_flags set enabled = true where name = 'learning_plans';   (learning_center must already be true)
--   2. set LEARNING_PLANS=1 in the build environment and redeploy.
-- Rollback (non-destructive; never drop the tables once members have real plans):
--   1. set LEARNING_PLANS off and redeploy;  2. update private.feature_flags set enabled = false where name = 'learning_plans';
--   Plans are kept, still readable, exportable and deletable by their owner; writes are refused. Dropping the tables is only
--   acceptable before any real plan exists (rollback of a fresh apply).

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
begin
  if to_regclass('public.learning_programs') is null
     or to_regprocedure('private.learning_key_ok(text)') is null
     or to_regprocedure('private.learning_note_ok(text)') is null
     or to_regprocedure('private.learning_center_enabled()') is null
     or to_regprocedure('private.may_interact()') is null then
    raise exception 'learning_plans: migrations 0064 and 0076 are not applied';
  end if;
end $$;

-- The planner's own fail-closed gate, separate from the Learning Center's. A missing row means FALSE; this migration
-- inserts it disabled. The three plan functions refuse to write unless BOTH gates are open. Reading, export and
-- delete-all stay available to the owner whatever the gates say (data rights).
insert into private.feature_flags (name, enabled) values ('learning_plans', false)
  on conflict (name) do nothing;

create or replace function private.learning_plans_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select f.enabled from private.feature_flags f where f.name = 'learning_plans'), false)
$$;
revoke all on function private.learning_plans_enabled() from public, anon, authenticated;

create table if not exists public.learning_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  subject text not null default '' check (char_length(subject) <= 40),
  level text not null default 'beginner' check (level in ('beginner', 'intermediate', 'advanced')),
  language text not null default 'en' check (language ~ '^[a-z]{2,3}$'),
  format text not null default 'mixed' check (format in ('read', 'listen', 'watch', 'mixed')),
  sessions_per_week smallint not null default 3 check (sessions_per_week between 1 and 14),
  minutes_per_session smallint not null default 20 check (minutes_per_session between 5 and 240),
  goal text not null default '' check (char_length(goal) <= 200),
  start_date date not null,
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

-- One ACTIVE plan per member (paused and archived plans are unlimited up to the total cap).
create unique index if not exists learning_plans_one_active on public.learning_plans (user_id) where status = 'active';
create index if not exists learning_plans_user on public.learning_plans (user_id, updated_at desc);

create table if not exists public.learning_plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null,
  user_id uuid not null,
  position smallint not null check (position between 0 and 59),
  item_key text not null check (private.learning_key_ok(item_key)),
  note text not null default '' check (private.learning_note_ok(note)),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (plan_id, user_id) references public.learning_plans (id, user_id) on delete cascade,
  unique (plan_id, position) deferrable initially deferred
);
create index if not exists learning_plan_items_plan on public.learning_plan_items (plan_id, position);
create index if not exists learning_plan_items_user on public.learning_plan_items (user_id);

alter table public.learning_plans enable row level security;
alter table public.learning_plan_items enable row level security;

drop trigger if exists learning_plans_set_updated_at on public.learning_plans;
create trigger learning_plans_set_updated_at before update on public.learning_plans
  for each row execute function public.set_updated_at();
drop trigger if exists learning_plan_items_set_updated_at on public.learning_plan_items;
create trigger learning_plan_items_set_updated_at before update on public.learning_plan_items
  for each row execute function public.set_updated_at();

-- Read and delete only. No insert or update grant: writes go through the functions below.
revoke all on public.learning_plans, public.learning_plan_items from anon, authenticated;
grant select, delete on public.learning_plans, public.learning_plan_items to authenticated;

drop policy if exists "Members read their own plans" on public.learning_plans;
create policy "Members read their own plans" on public.learning_plans for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Members delete their own plans" on public.learning_plans;
create policy "Members delete their own plans" on public.learning_plans for delete to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Members read their own plan tasks" on public.learning_plan_items;
create policy "Members read their own plan tasks" on public.learning_plan_items for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Members delete their own plan tasks" on public.learning_plan_items;
create policy "Members delete their own plan tasks" on public.learning_plan_items for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ─── Writes: the only door ──────────────────────────────────────────────
-- p_plan is the whole plan as the page holds it:
--   { title, subject, level, language, format, sessionsPerWeek, minutesPerSession, goal, startDate, status?,
--     items: [ { id?, key, note? } ... ] }   (items in the member's chosen order)
-- With p_id null a plan is created; otherwise the member's own plan is replaced field by field. Tasks listed with an id the
-- member owns keep their completion; tasks left out are removed; new ones are added. Returns the plan id.
create or replace function public.learning_plan_save(p_id uuid, p_plan jsonb)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_plan_id uuid := p_id;
  v_status text;
  v_spw integer;
  v_mps integer;
  v_start date;
  v_items jsonb;
  v_n integer;
  v_i integer;
  v_item jsonb;
  v_item_id uuid;
  v_key text;
  v_note text;
  v_seen uuid[] := '{}';
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '28000'; end if;
  if not private.learning_center_enabled() then raise exception 'learning_disabled' using errcode = 'P0001'; end if;
  if not private.learning_plans_enabled() then raise exception 'learning_disabled' using errcode = 'P0001'; end if;
  if not (select private.may_interact()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' then raise exception 'bad_request' using errcode = 'P0001'; end if;

  if jsonb_typeof(p_plan->'title') is distinct from 'string' or char_length(btrim(p_plan->>'title')) not between 1 and 80 then raise exception 'bad_title' using errcode = 'P0001'; end if;
  if char_length(coalesce(p_plan->>'subject', '')) > 40 then raise exception 'bad_request' using errcode = 'P0001'; end if;
  if coalesce(p_plan->>'level', 'beginner') not in ('beginner', 'intermediate', 'advanced') then raise exception 'bad_request' using errcode = 'P0001'; end if;
  if coalesce(p_plan->>'language', 'en') !~ '^[a-z]{2,3}$' then raise exception 'bad_request' using errcode = 'P0001'; end if;
  if coalesce(p_plan->>'format', 'mixed') not in ('read', 'listen', 'watch', 'mixed') then raise exception 'bad_request' using errcode = 'P0001'; end if;
  if char_length(coalesce(p_plan->>'goal', '')) > 200 then raise exception 'bad_request' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_plan->'sessionsPerWeek') is distinct from 'number' or jsonb_typeof(p_plan->'minutesPerSession') is distinct from 'number' then raise exception 'bad_cadence' using errcode = 'P0001'; end if;
  v_spw := (p_plan->>'sessionsPerWeek')::numeric::integer;
  v_mps := (p_plan->>'minutesPerSession')::numeric::integer;
  if (p_plan->>'sessionsPerWeek')::numeric <> v_spw or (p_plan->>'minutesPerSession')::numeric <> v_mps
     or v_spw not between 1 and 14 or v_mps not between 5 and 240 then raise exception 'bad_cadence' using errcode = 'P0001'; end if;
  if coalesce(p_plan->>'startDate', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'bad_date' using errcode = 'P0001'; end if;
  begin
    v_start := (p_plan->>'startDate')::date;
  exception when others then
    raise exception 'bad_date' using errcode = 'P0001';
  end;
  if v_start < date '2020-01-01' or v_start > date '2100-12-31' then raise exception 'bad_date' using errcode = 'P0001'; end if;
  v_status := coalesce(p_plan->>'status', 'active');
  if v_status not in ('active', 'paused', 'archived') then raise exception 'bad_status' using errcode = 'P0001'; end if;
  v_items := coalesce(p_plan->'items', '[]'::jsonb);
  if jsonb_typeof(v_items) <> 'array' then raise exception 'bad_items' using errcode = 'P0001'; end if;
  v_n := jsonb_array_length(v_items);
  if v_n > 60 then raise exception 'plan_full' using errcode = 'P0001'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 54));

  if v_plan_id is null then
    if (select count(*) from public.learning_plans p where p.user_id = v_uid) >= 12 then raise exception 'too_many_plans' using errcode = 'P0001'; end if;
  elsif not exists (select 1 from public.learning_plans p where p.id = v_plan_id and p.user_id = v_uid) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_status = 'active' and exists (select 1 from public.learning_plans p where p.user_id = v_uid and p.status = 'active' and p.id is distinct from v_plan_id) then
    raise exception 'active_plan_exists' using errcode = 'P0001';
  end if;

  if v_plan_id is null then
    insert into public.learning_plans (user_id, title, subject, level, language, format, sessions_per_week, minutes_per_session, goal, start_date, status)
      values (v_uid, btrim(p_plan->>'title'), coalesce(p_plan->>'subject', ''), coalesce(p_plan->>'level', 'beginner'), coalesce(p_plan->>'language', 'en'),
              coalesce(p_plan->>'format', 'mixed'), v_spw, v_mps, coalesce(p_plan->>'goal', ''), v_start, v_status)
      returning id into v_plan_id;
  else
    update public.learning_plans p
       set title = btrim(p_plan->>'title'), subject = coalesce(p_plan->>'subject', ''), level = coalesce(p_plan->>'level', 'beginner'),
           language = coalesce(p_plan->>'language', 'en'), format = coalesce(p_plan->>'format', 'mixed'), sessions_per_week = v_spw,
           minutes_per_session = v_mps, goal = coalesce(p_plan->>'goal', ''), start_date = v_start, status = v_status
     where p.id = v_plan_id and p.user_id = v_uid;
  end if;

  -- Validate every task first, then replace the list (positions are checked at commit, so reordering in one statement is fine).
  for v_i in 0 .. v_n - 1 loop
    v_item := v_items -> v_i;
    if jsonb_typeof(v_item) <> 'object' then raise exception 'bad_items' using errcode = 'P0001'; end if;
    v_key := v_item->>'key';
    if not private.learning_key_ok(v_key) then raise exception 'bad_key' using errcode = 'P0001'; end if;
    v_note := coalesce(v_item->>'note', '');
    if not private.learning_note_ok(v_note) then raise exception 'bad_note' using errcode = 'P0001'; end if;
    if v_item ? 'id' and (v_item->>'id') is not null then
      begin
        v_item_id := (v_item->>'id')::uuid;
      exception when others then
        raise exception 'bad_items' using errcode = 'P0001';
      end;
      if v_item_id = any (v_seen) then raise exception 'bad_items' using errcode = 'P0001'; end if;
      v_seen := v_seen || v_item_id;
    end if;
  end loop;

  delete from public.learning_plan_items i where i.plan_id = v_plan_id and i.user_id = v_uid and not (i.id = any (v_seen));
  for v_i in 0 .. v_n - 1 loop
    v_item := v_items -> v_i;
    v_note := coalesce(v_item->>'note', '');
    v_item_id := case when v_item ? 'id' and (v_item->>'id') is not null then (v_item->>'id')::uuid else null end;
    if v_item_id is not null and exists (select 1 from public.learning_plan_items i where i.id = v_item_id and i.plan_id = v_plan_id and i.user_id = v_uid) then
      -- A key change means a different task: it starts not done.
      update public.learning_plan_items i
         set position = v_i, note = v_note,
             done_at = case when i.item_key = v_item->>'key' then i.done_at else null end,
             item_key = v_item->>'key'
       where i.id = v_item_id;
    else
      insert into public.learning_plan_items (plan_id, user_id, position, item_key, note)
        values (v_plan_id, v_uid, v_i, v_item->>'key', v_note);
    end if;
  end loop;
  return v_plan_id;
end;
$$;

create or replace function public.learning_plan_set_status(p_id uuid, p_status text)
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
  if not private.learning_plans_enabled() then raise exception 'learning_disabled' using errcode = 'P0001'; end if;
  if not (select private.may_interact()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_id is null or p_status is null or p_status not in ('active', 'paused', 'archived') then raise exception 'bad_status' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 54));
  if p_status = 'active' and exists (select 1 from public.learning_plans p where p.user_id = v_uid and p.status = 'active' and p.id <> p_id) then
    raise exception 'active_plan_exists' using errcode = 'P0001';
  end if;
  update public.learning_plans p set status = p_status where p.id = p_id and p.user_id = v_uid;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

create or replace function public.learning_plan_set_done(p_item uuid, p_done boolean)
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
  if not private.learning_plans_enabled() then raise exception 'learning_disabled' using errcode = 'P0001'; end if;
  if not (select private.may_interact()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_item is null or p_done is null then raise exception 'bad_request' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 54));
  update public.learning_plan_items i
     set done_at = case when p_done then coalesce(i.done_at, now()) else null end
   where i.id = p_item and i.user_id = v_uid;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- Data rights, now covering the plans. Behaviour for settings, programs and shelf is exactly as in 0076.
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
    'programs', (select to_jsonb(x) from (select lp.hidden_programs, lp.today_visible from public.learning_programs lp where lp.id = v_uid) x),
    'items', coalesce((
      select jsonb_agg(to_jsonb(y) order by y.updated_at desc)
      from (select s.item_key, s.kind, s.status, s.note, s.created_at, s.updated_at from public.shelf_items s where s.user_id = v_uid) y
    ), '[]'::jsonb),
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', p.title, 'subject', p.subject, 'level', p.level, 'language', p.language, 'format', p.format,
        'sessions_per_week', p.sessions_per_week, 'minutes_per_session', p.minutes_per_session, 'goal', p.goal,
        'start_date', p.start_date, 'status', p.status, 'created_at', p.created_at, 'updated_at', p.updated_at,
        'tasks', coalesce((select jsonb_agg(jsonb_build_object('position', i.position, 'item_key', i.item_key, 'note', i.note, 'done_at', i.done_at) order by i.position)
                           from public.learning_plan_items i where i.plan_id = p.id and i.user_id = v_uid), '[]'::jsonb)
      ) order by p.created_at)
      from public.learning_plans p where p.user_id = v_uid
    ), '[]'::jsonb)
  );
end;
$$;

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
  v_programs integer;
  v_plans integer;
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 54));
  delete from public.shelf_items where user_id = v_uid;
  get diagnostics v_items = row_count;
  delete from public.learning_settings where id = v_uid;
  get diagnostics v_settings = row_count;
  delete from public.learning_programs where id = v_uid;
  get diagnostics v_programs = row_count;
  delete from public.learning_plans where user_id = v_uid; -- tasks go with them (cascade)
  get diagnostics v_plans = row_count;
  return jsonb_build_object('items', v_items, 'settings', v_settings, 'programs', v_programs, 'plans', v_plans);
end;
$$;

revoke all on function public.learning_plan_save(uuid, jsonb), public.learning_plan_set_status(uuid, text), public.learning_plan_set_done(uuid, boolean),
  public.learning_export(), public.learning_delete_all() from public, anon;
grant execute on function public.learning_plan_save(uuid, jsonb), public.learning_plan_set_status(uuid, text), public.learning_plan_set_done(uuid, boolean),
  public.learning_export(), public.learning_delete_all() to authenticated;

comment on table public.learning_plans is 'A member''s personal learning plan. Owner-only reads and deletes; writes only through learning_plan_save() and its siblings.';
comment on table public.learning_plan_items is 'The ordered tasks of a plan: Library keys with an optional note and completion time. The weekly schedule is computed, not stored.';

commit;
