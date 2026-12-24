-- Admin permission boundaries on a THROWAWAY database with the full migration chain (never production). Synthetic users only.
-- A refusal is either a privilege error (42501) or zero visible/changed rows (row-level security); both count as denied.
-- Proves what an anonymous caller, an ordinary member, a suspended member and an admin can read or call through the API roles,
-- and that admin lists show incomplete and suspended accounts. Prints PASS/FAIL per line and raises if anything failed.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1','admin@x.test',now()),
 ('00000000-0000-0000-0000-0000000000b1','member@x.test',now()),
 ('00000000-0000-0000-0000-0000000000c1','susp@x.test',now()),
 ('00000000-0000-0000-0000-0000000000d1','incomplete@x.test',null),
 ('00000000-0000-0000-0000-0000000000e1','other@x.test',now());
insert into public.profiles (id) values
 ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000b1'),('00000000-0000-0000-0000-0000000000c1'),
 ('00000000-0000-0000-0000-0000000000d1'),('00000000-0000-0000-0000-0000000000e1') on conflict (id) do nothing;
update public.profiles set is_admin = true, name = 'Admin One' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set name = 'Member One' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set suspended = true, name = 'Suspended One' where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set name = 'Other One' where id = '00000000-0000-0000-0000-0000000000e1';  -- d1 stays incomplete (no name)
insert into public.contact_messages (name, email, topic, message) values ('Visitor', 'v@x.test', 'general', 'hello');
insert into public.admin_actions (admin_id, action, target_id) values ('00000000-0000-0000-0000-0000000000a1', 'suspend', '00000000-0000-0000-0000-0000000000c1');
insert into public.reports (reporter_id, reported_id, reason) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000b1', 'test');

create temp table results(ok boolean, name text, detail text);
grant all on results to public;
create function pg_temp.as_(role_ text, uid text, q text) returns text language plpgsql as $f$
declare n text;
begin
  execute format('set local role %I', role_);
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  begin
    execute q into n;
  exception when others then n := 'error:' || sqlstate;
  end;
  execute 'reset role';
  return n;
end $f$;
create function pg_temp.chk(name text, got text, want text) returns void language plpgsql as $f$
begin
  insert into results values (got = any(string_to_array(want, '|')), name, 'got ' || coalesce(got, 'null') || ', want ' || want);
  raise notice '% % (got %, want %)', case when got = any(string_to_array(want, '|')) then 'PASS' else 'FAIL' end, name, got, want;
end $f$;
\set A '''00000000-0000-0000-0000-0000000000a1'''
\set M '''00000000-0000-0000-0000-0000000000b1'''
\set S '''00000000-0000-0000-0000-0000000000c1'''

-- tables only an admin should read
select pg_temp.chk('anon cannot read contact_messages', pg_temp.as_('anon', null, 'select count(*)::text from public.contact_messages'), '0|error:42501');
select pg_temp.chk('member sees 0 contact_messages', pg_temp.as_('authenticated', :M, 'select count(*)::text from public.contact_messages'), '0');
select pg_temp.chk('suspended member sees 0 contact_messages', pg_temp.as_('authenticated', :S, 'select count(*)::text from public.contact_messages'), '0');
select pg_temp.chk('admin sees contact_messages', pg_temp.as_('authenticated', :A, 'select count(*)::text from public.contact_messages'), '1');
select pg_temp.chk('anon cannot read admin_actions', pg_temp.as_('anon', null, 'select count(*)::text from public.admin_actions'), '0|error:42501');
select pg_temp.chk('member sees 0 admin_actions', pg_temp.as_('authenticated', :M, 'select count(*)::text from public.admin_actions'), '0');
select pg_temp.chk('admin sees admin_actions', pg_temp.as_('authenticated', :A, 'select count(*)::text from public.admin_actions'), '1');
select pg_temp.chk('member cannot see a report about themselves', pg_temp.as_('authenticated', :M, 'select count(*)::text from public.reports'), '0');
select pg_temp.chk('admin sees reports', pg_temp.as_('authenticated', :A, 'select count(*)::text from public.reports'), '1');

-- writes an ordinary member must not be able to make
select pg_temp.chk('member cannot promote themselves to admin', pg_temp.as_('authenticated', :M, $q$with u as (update public.profiles set is_admin = true where id = auth.uid() returning 1) select count(*)::text from u$q$), 'error:42501');
select pg_temp.chk('member cannot lift own suspension', pg_temp.as_('authenticated', :S, $q$with u as (update public.profiles set suspended = false where id = auth.uid() returning 1) select count(*)::text from u$q$), 'error:42501');
select pg_temp.chk('member cannot suspend another member', pg_temp.as_('authenticated', :M, $q$with u as (update public.profiles set suspended = true where id = '00000000-0000-0000-0000-0000000000e1' returning 1) select count(*)::text from u$q$), '0|error:42501');
select pg_temp.chk('member cannot write admin_actions', pg_temp.as_('authenticated', :M, $q$with i as (insert into public.admin_actions (action) values ('x') returning 1) select count(*)::text from i$q$), 'error:42501');
select pg_temp.chk('member cannot mark a contact message handled', pg_temp.as_('authenticated', :M, $q$with u as (update public.contact_messages set handled = true returning 1) select count(*)::text from u$q$), '0');

-- admin functions
select pg_temp.chk('member admin_list_users returns nothing', pg_temp.as_('authenticated', :M, 'select count(*)::text from public.admin_list_users()'), '0');
select pg_temp.chk('suspended member admin_list_users returns nothing', pg_temp.as_('authenticated', :S, 'select count(*)::text from public.admin_list_users()'), '0');
select pg_temp.chk('anon cannot call admin_list_users', pg_temp.as_('anon', null, 'select count(*)::text from public.admin_list_users()'), 'error:42501');
select pg_temp.chk('member cannot read another login email', pg_temp.as_('authenticated', :M, $q$select coalesce(public.admin_get_user_email('00000000-0000-0000-0000-0000000000e1'), 'null')$q$), 'null');
select pg_temp.chk('admin reads a login email', pg_temp.as_('authenticated', :A, $q$select public.admin_get_user_email('00000000-0000-0000-0000-0000000000e1')$q$), 'other@x.test');
select pg_temp.chk('member admin_dashboard_stats is empty', pg_temp.as_('authenticated', :M, 'select coalesce(public.admin_dashboard_stats()::text, ''null'')'), 'null');
select pg_temp.chk('admin_list_users shows all 5 accounts (incl. suspended and incomplete)', pg_temp.as_('authenticated', :A, 'select count(*)::text from public.admin_list_users()'), '5');
select pg_temp.chk('admin_list_users shows the suspended account as suspended', pg_temp.as_('authenticated', :A, $q$select count(*)::text from public.admin_list_users() where suspended$q$), '1');
select pg_temp.chk('admin_list_users shows the incomplete account (no name) with its email', pg_temp.as_('authenticated', :A, $q$select count(*)::text from public.admin_list_users() where email = 'incomplete@x.test'$q$), '1');
select pg_temp.chk('admin_dashboard_stats counts 1 suspended', pg_temp.as_('authenticated', :A, $q$select (public.admin_dashboard_stats()->>'suspended_users')$q$), '1');
select pg_temp.chk('member cannot dismiss a report', pg_temp.as_('authenticated', :M, $q$select public.admin_dismiss_report((select id from public.reports limit 1))::text$q$), 'error:P0002|error:42501');

-- a deleted account disappears from the admin list and cascades its profile
delete from auth.users where id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.chk('deleted login leaves no profile row', (select count(*)::text from public.profiles where id = '00000000-0000-0000-0000-0000000000e1'), '0');
select pg_temp.chk('admin_list_users no longer lists the deleted account', pg_temp.as_('authenticated', :A, 'select count(*)::text from public.admin_list_users()'), '4');

do $$ begin
  if exists (select 1 from results where not ok) then
    raise exception 'admin boundary tests failed: %', (select string_agg(name || ' (' || detail || ')', '; ') from results where not ok);
  end if;
end $$;
