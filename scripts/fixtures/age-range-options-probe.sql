-- Run after ALL migrations including 0074 (throwaway Postgres only). Rolled back.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000301','o@example.test');
do $$
declare v text;
begin
  foreach v in array array['', 'beis_medrash','kollel','18-20','21-23','24-26','27-30','31-35','36-40','41-50','51-60','61-70','71-80','81+','18-22','23-25','26-30'] loop
    update public.profiles set age_range = v where id = '00000000-0000-0000-0000-000000000301';
  end loop;
  begin
    update public.profiles set age_range = 'banana' where id = '00000000-0000-0000-0000-000000000301';
    raise exception 'an invalid age range was accepted';
  exception when check_violation then null; end;
end $$;
rollback;
select 'age-range options probe passed' as result;
