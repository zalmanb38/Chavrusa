-- 0076 (confirmed against main, which ends at 0074, and open PR #191, which holds 0075, on 2026-12-22; re-check before applying) — Today's Learning: which programs a
-- member wants to see. PROPOSED, NOT APPLIED. Do not run without Zalman's approval.
--
-- Why a table of its own and not columns on learning_settings
--   A learning_settings row means "this member saved a time zone": the Learning page treats a saved row's time zone as
--   authoritative and only offers the browser's zone when there is no row. Saving a program choice through
--   learning_settings_save() would have to create a row with the UTC default and silently turn that offer off. A small
--   sibling table keeps the same architecture (owner-only reads, writes only through a gated SECURITY DEFINER
--   function, export and delete-all coverage, cascade on account deletion) without touching the saved time zone or the
--   Israel/Diaspora choice.
--
-- Model
--   hidden_programs: the programs the member hid (a deny list). A program that becomes verified later shows for
--   everyone who has not hidden it, and nobody's earlier choices change. today_visible = false hides the whole card.
--   No row means the defaults: everything verified shows.
--
-- Writes: learning_programs_save(text[], boolean) only, with the same checks as learning_settings_save: signed in,
-- gate open, may interact, then the values. Reads and deletes are the owner's through row-level security.
-- Data rights: learning_export() now includes the choices and learning_delete_all() removes them in the same
-- transaction (both are re-declared below; their earlier behaviour is unchanged).
--
-- Safe to re-run. Reversible: drop function learning_programs_save, drop table learning_programs, and re-apply the
-- 0064 definitions of learning_export and learning_delete_all.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
begin
  if to_regclass('public.learning_settings') is null
     or to_regprocedure('private.learning_center_enabled()') is null
     or to_regprocedure('private.may_interact()') is null then
    raise exception 'learning_program_choices: migration 0064 (Learning Center foundations) is not applied';
  end if;
end $$;

-- The allowed keys, in one place. Keep in step with PROGRAM_KEYS in src/lib/learning-center/programs.ts.
create or replace function private.learning_program_keys_ok(p_keys text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_keys is not null
     and cardinality(p_keys) <= 10
     and p_keys <@ array['chumash','tehillimMonthly','tehillimWeekly','tanya','hayomYom','rambam1','rambam3','seferHamitzvos','dafYomi','mishnahYomi']::text[]
     and cardinality(p_keys) = (select count(distinct k) from unnest(p_keys) as k)
$$;
-- A CHECK runs with the writer's rights, so the writers (members through the SECURITY DEFINER function, and the service
-- role directly) must be able to execute this pure, immutable list check. It reveals nothing and changes nothing.
revoke all on function private.learning_program_keys_ok(text[]) from public, anon;
grant execute on function private.learning_program_keys_ok(text[]) to authenticated, service_role;

create table if not exists public.learning_programs (
  id uuid primary key references public.profiles(id) on delete cascade,
  hidden_programs text[] not null default '{}' check (private.learning_program_keys_ok(hidden_programs)),
  today_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.learning_programs enable row level security;

drop trigger if exists learning_programs_set_updated_at on public.learning_programs;
create trigger learning_programs_set_updated_at
  before update on public.learning_programs
  for each row execute function public.set_updated_at();

-- Read and delete only. No insert or update grant: writes go through learning_programs_save().
revoke all on public.learning_programs from anon, authenticated;
grant select, delete on public.learning_programs to authenticated;

drop policy if exists "Members read their own learning programs" on public.learning_programs;
create policy "Members read their own learning programs"
  on public.learning_programs for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Members delete their own learning programs" on public.learning_programs;
create policy "Members delete their own learning programs"
  on public.learning_programs for delete to authenticated
  using ((select auth.uid()) = id);

create or replace function public.learning_programs_save(p_hidden text[], p_visible boolean)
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
  if p_visible is null then raise exception 'bad_visible' using errcode = 'P0001'; end if;
  if not private.learning_program_keys_ok(p_hidden) then raise exception 'bad_hidden' using errcode = 'P0001'; end if;

  -- Same per-member lock as every other Learning Center write, so a save cannot reappear half-way through a delete-all.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 54));
  insert into public.learning_programs (id, hidden_programs, today_visible)
    values (v_uid, (select coalesce(array_agg(k order by k), '{}') from unnest(p_hidden) as k), p_visible)
  on conflict (id) do update
    set hidden_programs = excluded.hidden_programs, today_visible = excluded.today_visible;
end;
$$;

-- Data rights, now covering the choices. Behaviour for settings and shelf is exactly as in 0064.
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
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 54));
  delete from public.shelf_items where user_id = v_uid;
  get diagnostics v_items = row_count;
  delete from public.learning_settings where id = v_uid;
  get diagnostics v_settings = row_count;
  delete from public.learning_programs where id = v_uid;
  get diagnostics v_programs = row_count;
  return jsonb_build_object('items', v_items, 'settings', v_settings, 'programs', v_programs);
end;
$$;

revoke all on function public.learning_programs_save(text[], boolean), public.learning_export(), public.learning_delete_all()
  from public, anon;
grant execute on function public.learning_programs_save(text[], boolean), public.learning_export(), public.learning_delete_all()
  to authenticated;

comment on table public.learning_programs is
  'Which Today''s Learning programs a member hides. Owner-only reads; writes only through learning_programs_save(); no row means the defaults.';

commit;
