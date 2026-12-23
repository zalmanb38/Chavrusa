-- Regression test for 0086. THROWAWAY DATABASE ONLY (never production): one block performs a write as the
-- `authenticated` role inside a transaction that is always rolled back.
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/0086_profile_age_ranges_read_only.sql
\set ON_ERROR_STOP on
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if has_table_privilege(r, 'public.profile_age_ranges', 'INSERT,UPDATE,DELETE,TRUNCATE') then
      raise exception '% has a write privilege on public.profile_age_ranges', r;
    end if;
    if has_column_privilege(r, 'public.profile_age_ranges', 'id', 'INSERT,UPDATE')
       or has_column_privilege(r, 'public.profile_age_ranges', 'age_range', 'INSERT,UPDATE') then
      raise exception '% has a column write privilege on public.profile_age_ranges', r;
    end if;
  end loop;
  if exists (
    select 1 from pg_class c, lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
    where c.oid = 'public.profile_age_ranges'::regclass
      and a.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
      and a.grantee not in (c.relowner, coalesce((select oid from pg_roles where rolname = 'service_role'), 0))
  ) then raise exception 'unexpected table write grantee'; end if;
  if exists (
    select 1 from pg_attribute at, lateral aclexplode(at.attacl) a
    where at.attrelid = 'public.profile_age_ranges'::regclass and at.attnum > 0 and at.attacl is not null
      and a.privilege_type in ('INSERT', 'UPDATE')
      and a.grantee not in ((select relowner from pg_class where oid = at.attrelid), coalesce((select oid from pg_roles where rolname = 'service_role'), 0))
  ) then raise exception 'unexpected column write grantee'; end if;
  if exists (select 1 from information_schema.column_privileges
      where table_schema = 'public' and table_name = 'profile_age_ranges'
        and privilege_type in ('INSERT', 'UPDATE') and grantee in ('anon', 'authenticated', 'PUBLIC')) then
    raise exception 'column_privileges shows a write grant';
  end if;
  if not has_table_privilege('authenticated', 'public.profile_age_ranges', 'SELECT') then
    raise exception 'authenticated lost SELECT';
  end if;
  if has_table_privilege('anon', 'public.profile_age_ranges', 'SELECT') then
    raise exception 'anon can read the view';
  end if;
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('v', 'm', 'f') and n.nspname in ('public', 'private')
      and (has_table_privilege('anon', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE')
        or has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE'))
  ) then
    raise exception 'an API role has write privileges on a view or foreign table';
  end if;
end $$;

begin;
do $$
declare victim uuid; n int; refused boolean := false;
begin
  select id into victim from public.profiles limit 1;
  if victim is null then raise notice 'no profile rows; write check skipped'; return; end if;
  set local role authenticated;
  begin
    delete from public.profile_age_ranges where id = victim;
  exception when insufficient_privilege then refused := true;
  end;
  reset role;
  select count(*) into n from public.profiles where id = victim;
  if not refused or n <> 1 then raise exception 'write through the view was not refused'; end if;
end $$;
rollback;
