\set ON_ERROR_STOP on
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000b2');
grant all on all tables in schema public to service_role;
begin; set local role authenticated; set local "request.jwt.claim.sub"='00000000-0000-0000-0000-0000000000a1';
insert into ai_chavrusa_consent(member_id) values ('00000000-0000-0000-0000-0000000000a1');
do $$ begin begin insert into ai_chavrusa_consent(member_id) values ('00000000-0000-0000-0000-0000000000b2'); raise exception 'FAIL consent for others'; exception when insufficient_privilege or check_violation then null; end; end $$;
do $$ begin begin insert into ai_chavrusa_usage(member_id, estimate_micros, cost_micros) values ('00000000-0000-0000-0000-0000000000a1',1,0); raise exception 'FAIL member wrote usage'; exception when insufficient_privilege then null; end; end $$;
do $$ begin begin perform ai_chavrusa_reserve('00000000-0000-0000-0000-0000000000a1',1000,5,5,100000); raise exception 'FAIL member called reserve'; exception when insufficient_privilege then null; end; end $$;
commit;
set role service_role;
do $$ declare r jsonb; id1 uuid; begin
  r := ai_chavrusa_reserve('00000000-0000-0000-0000-0000000000b2',1000,5,5,100000);
  if r->>'denied' <> 'no_consent' then raise exception 'FAIL no_consent %', r; end if;
  r := ai_chavrusa_reserve('00000000-0000-0000-0000-0000000000a1',1000,2,5,100000);
  id1 := (r->>'id')::uuid; if id1 is null then raise exception 'FAIL reserve %', r; end if;
  perform ai_chavrusa_settle(id1, 10, 20, 400, 'answered');
  if (select cost_micros from ai_chavrusa_usage where id=id1) <> 400 then raise exception 'FAIL settle'; end if;
  perform ai_chavrusa_settle(id1, 10, 20, 900, 'again');
  if (select cost_micros from ai_chavrusa_usage where id=id1) <> 400 then raise exception 'FAIL settle twice'; end if;
  r := ai_chavrusa_reserve('00000000-0000-0000-0000-0000000000a1',1000,2,5,100000);
  if r->>'id' is null then raise exception 'FAIL second'; end if;
  r := ai_chavrusa_reserve('00000000-0000-0000-0000-0000000000a1',1000,2,5,100000);
  if r->>'denied' <> 'member_hourly' then raise exception 'FAIL hourly %', r; end if;
  -- settle cannot exceed the reservation
  perform ai_chavrusa_settle((select id from ai_chavrusa_usage where settled_at is null limit 1), 1,1, 999999, 'x');
  if (select max(cost_micros) from ai_chavrusa_usage) > 1000 then raise exception 'FAIL overshoot'; end if;
  -- monthly cap: spent 400+1000 so far; cap 2000 and estimate 1000 -> denied
  delete from ai_chavrusa_usage where created_at < now() + interval '1 day' and false;
  update ai_chavrusa_usage set created_at = now() - interval '2 hours';
  r := ai_chavrusa_reserve('00000000-0000-0000-0000-0000000000a1',1000,50,50,2000);
  if r->>'denied' <> 'monthly_cap' then raise exception 'FAIL cap %', r; end if;
  r := ai_chavrusa_reserve('00000000-0000-0000-0000-0000000000a1',500,50,50,2000);
  if r->>'id' is null then raise exception 'FAIL under cap %', r; end if;
  -- daily
  update ai_chavrusa_usage set created_at = now() - interval '3 hours';
  r := ai_chavrusa_reserve('00000000-0000-0000-0000-0000000000a1',1,50,3,100000000);
  if r->>'denied' <> 'member_daily' then raise exception 'FAIL daily %', r; end if;
  begin perform ai_chavrusa_reserve('00000000-0000-0000-0000-0000000000a1',0,5,5,100); raise exception 'FAIL zero estimate'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
-- account deletion cascades
reset role;
delete from auth.users where id='00000000-0000-0000-0000-0000000000a1';
do $$ begin if exists(select 1 from ai_chavrusa_usage) or exists(select 1 from ai_chavrusa_consent) then raise exception 'FAIL cascade'; end if; end $$;
\echo ALL SQL CHECKS PASSED
