-- Synthetic probe for ACCOUNT-PRIVACY-01 (run on a throwaway Postgres only, after the
-- repo migrations and PROVISIONAL-0054a / 0054c). Creates two synthetic members with
-- a record in every member-linked table, deletes one login, and asserts that nothing
-- of theirs is left and that the other member is intact.
\set ON_ERROR_STOP on
\set A '00000000-0000-0000-0000-0000000000a1'
\set B '00000000-0000-0000-0000-0000000000b1'
\set R '22222222-2222-2222-2222-222222222222'
begin;
insert into auth.users(id,email) values (:'A','probe-a@example.test'),(:'B','probe-b@example.test');
insert into age_confirmations(user_id) values (:'A'),(:'B');
update profiles set name='Probe A', phone='+15550000001' where id=:'A';
insert into profile_names(id,full_name) values (:'A','Probe Alef') on conflict do nothing;
insert into profile_contacts(id,whatsapp) values (:'A','+15550000011') on conflict (id) do update set whatsapp=excluded.whatsapp;
insert into profile_photos(id,storage_path) values (:'A','probe-a/photo.jpg');
insert into notification_preferences(id) values (:'A') on conflict do nothing;
insert into sms_sends(user_id,kind) values (:'A','probe');
insert into phone_verification_attempts(user_id,phone) values (:'A','+15550000001');
insert into welcome_emails(user_id) values (:'A') on conflict do nothing;
insert into blocks(blocker_id,blocked_id) values (:'A',:'B'),(:'B',:'A');
insert into connect_requests(id,requester_id,recipient_id,status) values (:'R',:'A',:'B','accepted');
insert into messages(connect_request_id,sender_id,body) values (:'R',:'A','x'),(:'R',:'B','y');
-- Both members propose sessions: the proposer references profiles directly.
insert into study_sessions(connect_request_id,proposed_by,scheduled_at) values (:'R',:'A',now()+interval '1 day'),(:'R',:'B',now()+interval '2 days');
insert into reports(reporter_id,reported_id,reason,connect_request_id) values (:'B',:'A','probe',:'R'),(:'A',:'B','probe',:'R');
insert into match_endings(participant_a,participant_b) values (:'A',:'B');
insert into contact_messages(name,email,topic,message,user_id) values ('Probe A','probe-a@example.test','general','probe',:'A');
insert into admin_actions(admin_id,action,target_id,target_label) values (:'B','probe',:'A','Probe A');
savepoint before_delete;
delete from auth.users where id=:'A';
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000a1';
  n int; t text; bad text := '';
begin
  for t in select unnest(array['profiles','profile_names','profile_contacts','profile_photos','notification_preferences','sms_sends','phone_verification_attempts','welcome_emails','age_confirmations']) loop
    execute format('select count(*) from public.%I where %s = $1', t, case when t in ('sms_sends','phone_verification_attempts','welcome_emails','age_confirmations') then 'user_id' else 'id' end) into n using a;
    if n <> 0 then bad := bad || t || ' '; end if;
  end loop;
  select count(*) into n from public.connect_requests where requester_id=a or recipient_id=a; if n<>0 then bad := bad||'connect_requests '; end if;
  select count(*) into n from public.messages where sender_id=a; if n<>0 then bad := bad||'messages '; end if;
  select count(*) into n from public.study_sessions where proposed_by=a; if n<>0 then bad := bad||'study_sessions '; end if;
  select count(*) into n from public.blocks where blocker_id=a or blocked_id=a; if n<>0 then bad := bad||'blocks '; end if;
  select count(*) into n from public.reports where reporter_id=a or reported_id=a; if n<>0 then bad := bad||'reports '; end if;
  select count(*) into n from public.match_endings where participant_a=a or participant_b=a; if n<>0 then bad := bad||'match_endings '; end if;
  if bad <> '' then raise exception 'left behind: %', bad; end if;
  -- B is intact, and the thread B shared with A is gone with it.
  select count(*) into n from public.profiles where id='00000000-0000-0000-0000-0000000000b1'; if n<>1 then raise exception 'B lost'; end if;
  select count(*) into n from public.messages; if n<>0 then raise exception 'thread messages remain'; end if;
  -- Documented, policy-pending leftovers (decisions P3/P4 in the report):
  select count(*) into n from public.contact_messages where email='probe-a@example.test'; raise notice 'contact_messages kept: %', n;
  select count(*) into n from public.admin_actions where target_label='Probe A'; raise notice 'admin_actions labels kept: %', n;
end $$;
rollback;
select 'probe finished; transaction rolled back' as result;
