-- Synthetic probe for 0069 (throwaway Postgres only; rolled back). Run after 0066-0069.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000009a1','x@example.test'),
 ('00000000-0000-0000-0000-0000000009b1','y@example.test');
insert into age_confirmations select id from auth.users where id::text like '%0009%';
update profiles set name='Xavier' where id='00000000-0000-0000-0000-0000000009a1';
update profiles set name='Yael' where id='00000000-0000-0000-0000-0000000009b1';
insert into admin_actions(action,target_id,target_label,detail) values
 ('profile_edited','00000000-0000-0000-0000-0000000009a1','Xavier','note'),
 ('profile_edited','00000000-0000-0000-0000-0000000009b1','Yael','');
do $$ declare n int; begin
  select count(*) into n from admin_actions where target_label='Yael'; if n<>1 then raise exception 'existing member label must stay'; end if;
end $$;
delete from auth.users where id='00000000-0000-0000-0000-0000000009a1';
do $$ declare n int; begin
  select count(*) into n from admin_actions where target_id='00000000-0000-0000-0000-0000000009a1' and target_label='' and detail='note';
  if n<>1 then raise exception 'deleted member label should be blank, event and detail kept (got %)', n; end if;
  select count(*) into n from admin_actions where target_label='Yael'; if n<>1 then raise exception 'other member label changed'; end if;
end $$;
-- an account_deleted entry never keeps a label, even for a member that still exists
insert into admin_actions(action,target_id,target_label) values ('account_deleted','00000000-0000-0000-0000-0000000009b1','Yael');
do $$ declare n int; begin
  select count(*) into n from admin_actions where action='account_deleted' and target_label<>''; if n<>0 then raise exception 'account_deleted kept a label'; end if;
end $$;
-- an entry written after the member is already gone is blank too
insert into admin_actions(action,target_id,target_label) values ('suspended','00000000-0000-0000-0000-0000000009c1','Ghost');
do $$ declare n int; begin
  select count(*) into n from admin_actions where target_label='Ghost'; if n<>0 then raise exception 'label kept for missing target'; end if;
end $$;
rollback;
select 'probe 0069 passed' as result;
