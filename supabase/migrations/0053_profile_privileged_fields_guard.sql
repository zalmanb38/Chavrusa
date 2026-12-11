-- 0053: harden profile field handling.
-- Profile fields that only the service may set are enforced by database triggers, and profile deletion and
-- admin email lookup are restricted to the intended roles. Applied as one transaction; fix forward with a new migration.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- 0. Pre-conditions: fail (and roll back) if the starting state is not what this migration assumes.
do $$
begin
  if to_regprocedure('public.protect_privileged_profile_fields()') is null
     or to_regprocedure('public.admin_get_user_email(uuid)') is null
     or to_regprocedure('public.is_admin()') is null then
    raise exception 'pre-condition: expected functions missing';
  end if;
  if not has_function_privilege('authenticated', 'public.admin_get_user_email(uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.admin_get_user_email(uuid)', 'execute') then
    raise exception 'pre-condition: admin_get_user_email must already be executable by authenticated and service_role';
  end if;
  if not has_table_privilege('authenticated', 'public.profiles', 'insert')
     or not has_table_privilege('authenticated', 'public.profiles', 'update')
     or not has_table_privilege('service_role', 'public.profiles', 'truncate') then
    raise exception 'pre-condition: unexpected profiles privileges';
  end if;
  if exists (select 1 from pg_trigger where tgrelid = 'public.profiles'::regclass and tgname = 'profiles_protect_privileged_insert') then
    raise exception 'pre-condition: insert guard already present';
  end if;
end $$;

-- A. UPDATE guard (fail closed, NULL-safe, SECURITY INVOKER).
create or replace function public.protect_privileged_profile_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  trusted boolean := current_user in ('service_role', 'postgres');
  moderator boolean := (not trusted) and coalesce(public.is_admin(), false);
begin
  if not trusted then
    if not moderator then
      new.phone_verified := old.phone_verified;
      new.suspended := old.suspended;
      new.is_active := old.is_active;
      new.photo_public := old.photo_public;
    end if;
    new.is_admin := old.is_admin;
    new.match_count := old.match_count;
  elsif new.match_count is distinct from old.match_count then
    new.match_count := (
      select count(*) from public.connect_requests cr
      where cr.status = 'accepted' and (cr.requester_id = new.id or cr.recipient_id = new.id)
    );
  end if;
  return new;
end;
$$;
revoke all on function public.protect_privileged_profile_fields() from public, anon, authenticated;

-- B. INSERT guard (new): untrusted inserts get safe defaults; no admin exception.
create or replace function public.protect_privileged_profile_fields_on_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('service_role', 'postgres') then
    new.is_admin := false;
    new.suspended := false;
    new.phone_verified := false;
    new.is_active := true;
    new.photo_public := false;
    new.match_count := 0;
  end if;
  return new;
end;
$$;
revoke all on function public.protect_privileged_profile_fields_on_insert() from public, anon, authenticated;

drop trigger if exists profiles_protect_privileged_insert on public.profiles;
create trigger profiles_protect_privileged_insert
  before insert on public.profiles
  for each row execute function public.protect_privileged_profile_fields_on_insert();

-- C. No member self-delete.
drop policy if exists "Users can delete their own profile" on public.profiles;

-- D. Admin email RPC: revoke only (no grants; pre-condition proved authenticated/service_role already hold it).
revoke execute on function public.admin_get_user_email(uuid) from public, anon;

-- E. TRUNCATE is not subject to RLS; revoke only.
revoke truncate on public.profiles from public, anon, authenticated;

-- F. Post-conditions (any failure rolls everything back).
do $$
declare t record;
begin
  -- effective privileges
  if has_table_privilege('anon','public.profiles','truncate') or has_table_privilege('authenticated','public.profiles','truncate')
     or has_table_privilege('authenticator','public.profiles','truncate')
     or exists (select 1 from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
                where c.oid='public.profiles'::regclass and a.grantee=0 and a.privilege_type='TRUNCATE') then
    raise exception 'TRUNCATE still effective for an untrusted role';
  end if;
  if not has_table_privilege('service_role','public.profiles','truncate') then raise exception 'service_role lost TRUNCATE'; end if;
  if not has_table_privilege('authenticated','public.profiles','insert') or not has_table_privilege('authenticated','public.profiles','update') then
    raise exception 'authenticated lost profile INSERT/UPDATE';
  end if;
  if has_function_privilege('anon','public.admin_get_user_email(uuid)','execute')
     or exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                where p.oid='public.admin_get_user_email(uuid)'::regprocedure and a.grantee=0)
     or not has_function_privilege('authenticated','public.admin_get_user_email(uuid)','execute')
     or not has_function_privilege('service_role','public.admin_get_user_email(uuid)','execute') then
    raise exception 'admin_get_user_email privileges wrong';
  end if;
  if exists (select 1 from pg_policies where schemaname='public' and tablename='profiles' and cmd='DELETE'
             and roles @> array['authenticated']::name[] and policyname <> 'Admins can delete any profile') then
    raise exception 'a non-admin DELETE policy remains on profiles';
  end if;
  -- guard triggers: exact timing, events, binding, mode, enabled state
  for t in
    select * from (values
      ('profiles_protect_privileged',        'public.protect_privileged_profile_fields()'::regprocedure,           19),  -- ROW|BEFORE|UPDATE
      ('profiles_protect_privileged_insert', 'public.protect_privileged_profile_fields_on_insert()'::regprocedure, 7)    -- ROW|BEFORE|INSERT
    ) v(name, fn, ttype)
  loop
    if (select count(*) from pg_trigger g where g.tgrelid='public.profiles'::regclass and g.tgname=t.name
          and g.tgfoid=t.fn and g.tgtype=t.ttype and g.tgenabled='O' and not g.tgisinternal and g.tgqual is null
          and g.tgnargs=0 and g.tgattr::text = '') <> 1 then
      raise exception 'trigger % has wrong timing/events/binding/state', t.name;
    end if;
    if (select p.prosecdef or p.provolatile <> 'v' or coalesce(p.proconfig,'{}') <> array['search_path=""']
        from pg_proc p where p.oid = t.fn) then
      raise exception 'function for % must be SECURITY INVOKER with empty search_path', t.name;
    end if;
    if has_function_privilege('anon', t.fn, 'execute') or has_function_privilege('authenticated', t.fn, 'execute')
       or exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.oid=t.fn and a.grantee=0) then
      raise exception 'guard function % is callable by API roles/PUBLIC', t.name;
    end if;
  end loop;
  if (select count(*) from pg_trigger g where g.tgrelid='public.profiles'::regclass and not g.tgisinternal and g.tgenabled <> 'O') > 0 then
    raise exception 'a profiles trigger is disabled';
  end if;
  if exists (select 1 from pg_proc where oid in ('public.protect_privileged_profile_fields()'::regprocedure,'public.protect_privileged_profile_fields_on_insert()'::regprocedure)
             and pg_get_userbyid(proowner) <> 'postgres') then
    raise exception 'guard functions must be owned by postgres';
  end if;
end $$;

commit;
-- Fix forward with a new migration rather than reverting this one.
