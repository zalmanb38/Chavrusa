-- Run after ALL migrations including 0072 (throwaway Postgres only). Rolled back.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000201','a@example.test'),('00000000-0000-0000-0000-000000000202','b@example.test');
insert into age_confirmations select id from auth.users where email in ('a@example.test','b@example.test');
update profiles set name='A', is_looking=true, age_range='31-35', hidden_fields='{age_range}' where id='00000000-0000-0000-0000-000000000201';
update profiles set name='B', is_looking=true where id='00000000-0000-0000-0000-000000000202';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000202',true), set_config('request.jwt.claim.role','authenticated',true);
do $$
begin
  begin
    perform age_range from public.profiles;
    raise exception 'raw age_range select was allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform id from public.profiles where age_range = '31-35';
    raise exception 'filtering on raw age_range was allowed';
  exception when insufficient_privilege then null; end;
  if (select age_range from public.profile_age_ranges where id='00000000-0000-0000-0000-000000000201') <> '' then
    raise exception 'stranger sees a hidden age range through the view';
  end if;
  -- the member can still save their own profile (invoker function, upsert path)
  perform public.save_profile('{"name":"B2","age_range":"41-50","languages":["en"],"topics":["gemara"]}'::jsonb, '', '{}'::jsonb);
  if (select age_range from public.profile_age_ranges where id='00000000-0000-0000-0000-000000000202') <> '41-50' then
    raise exception 'own age range not readable through the view after save';
  end if;
  -- every option the site offers saves through save_profile with the raw column revoked (0072 + 0074)
  declare v text;
  begin
    foreach v in array array['beis_medrash','kollel','18-20','21-23','24-26','27-30','31-35'] loop
      perform public.save_profile(('{"name":"B2","age_range":"' || v || '","languages":["en"],"topics":["gemara"]}')::jsonb, '', '{}'::jsonb);
      if (select age_range from public.profile_age_ranges where id='00000000-0000-0000-0000-000000000202') <> v then
        raise exception 'age range % did not save', v;
      end if;
    end loop;
  end;
end $$;
rollback;
select 'age-range revoke probe passed' as result;
