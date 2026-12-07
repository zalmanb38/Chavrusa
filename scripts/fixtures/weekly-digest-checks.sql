-- Execute after the synthetic schema, 0039 and 0052.
do $$
declare
  rid uuid := md5('recipient')::uuid;
  keys text[] := '{a,b,c,d}';
  shifted date := ((now() at time zone 'UTC') - interval '15 hours')::date;
  cutoff timestamptz := ((shifted-extract(dow from shifted)::int) + time '15:00') at time zone 'UTC';
  w date;
  d jsonb;
  ed jsonb;
begin
  insert into profiles(id,topics,created_at) values(rid,'{a,b,c,d,other,retired}',now()-interval '30 days');
  insert into auth.users values(rid,'fixture@example.invalid',now());
  insert into age_confirmations values(rid);
  insert into profiles(id,topics) values
    (md5('visible')::uuid,'{a,other}'),(md5('blocked')::uuid,'{b}'),
    (md5('blocker')::uuid,'{c}'),(md5('unverified')::uuid,'{d}'),
    (md5('hidden')::uuid,'{b}'),(md5('suspended')::uuid,'{c}'),
    (md5('not-looking')::uuid,'{b}'),(md5('old')::uuid,'{b}'),(md5('other')::uuid,'{other}');
  update profiles set created_at=cutoff-interval '1 day' where id<>rid;
  insert into profiles(id,topics,preference,languages,created_at) values
    (md5('wrong-meeting')::uuid,'{b}','in_person','{en}',cutoff),
    (md5('wrong-spoken')::uuid,'{b}','both','{fr}',cutoff),
    (md5('retired')::uuid,'{retired}','both','{en}',cutoff);
  insert into age_confirmations select id from profiles where id<>rid;
  insert into profiles(id,topics,created_at) values(md5('no-age')::uuid,'{a}',cutoff);
  update profiles set preference='both',topics='{a,c}' where id=md5('visible')::uuid;
  insert into blocks values (rid,md5('blocked')::uuid),(md5('blocker')::uuid,rid);
  update profiles set phone_verified=false where id=md5('unverified')::uuid;
  update profiles set is_active=false where id=md5('hidden')::uuid;
  update profiles set suspended=true where id=md5('suspended')::uuid;
  update profiles set is_looking=false where id=md5('not-looking')::uuid;
  update profiles set created_at=cutoff-interval '7 days 1 second' where id=md5('old')::uuid;
  select to_jsonb(x) into d from digest_private.content(false,cutoff,rid,keys) x;
  assert d->>'new_member_count'='2' and d->'shared_topics'='["a","c","d"]'::jsonb;
  select to_jsonb(x) into d from digest_private.content(true,cutoff,rid,keys) x;
  assert d->>'new_member_count'='1' and d->'shared_topics'='["a","c"]'::jsonb;
  delete from age_confirmations where user_id=rid;
  assert not exists(select from digest_private.content(false,cutoff,rid,keys));
  insert into age_confirmations values(rid);
  update profiles set phone_verified=false where id=rid;
  assert not exists(select from digest_private.content(true,cutoff,rid,keys));
  update profiles set phone_verified=true where id=rid;
  assert not has_function_privilege('authenticated','weekly_digest_open(boolean,text[])','execute');
  assert has_function_privilege('service_role','weekly_digest_open(boolean,text[])','execute');
  assert not has_schema_privilege('authenticated','digest_private','usage');
  ed := weekly_digest_open(true,keys);
  w := (ed->>'week')::date;
  d := weekly_digest_read(w,rid,true);
  assert not exists(select from weekly_digest_browse(w,rid,true,null));
  assert weekly_digest_claim(w,rid,true,d,'same')='claimed';
  assert weekly_digest_claim(w,rid,true,d,'same')='skipped';
  update digest_private.claims set lease_until=now()-interval '1 second';
  assert weekly_digest_claim(w,rid,true,d,'same')='claimed';
  assert weekly_digest_claim(w,rid,true,d,'changed')='uncertain';
  assert weekly_digest_claim(w,rid,true,d,'same')='skipped';
  update digest_private.claims set invalidated=false,first_attempt=now()-interval '24 hours';
  assert weekly_digest_claim(w,rid,true,d,'same')='uncertain';
  update digest_private.claims set invalidated=false;
  insert into notification_preferences(id,new_member_emails) values(rid,false);
  update notification_preferences set new_member_emails=true where id=rid;
  assert weekly_digest_read(w,rid,true) is null;
  update digest_private.claims set invalidated=false;
  insert into blocks values(rid,md5('visible')::uuid);
  delete from blocks where blocked_id=md5('visible')::uuid;
  assert weekly_digest_read(w,rid,true) is null;
  assert weekly_digest_accept(w,rid,'same');
  assert (select count(*)=1 from weekly_digest_browse(w,rid,true,'c'));
  assert not exists(select from weekly_digest_browse(w,rid,true,'d'));
  assert not exists(select from weekly_digest_browse(w-7,rid,true,null));
  assert not exists(select from weekly_digest_browse(w,md5('wrong viewer')::uuid,true,null));
  assert not has_function_privilege('authenticated','weekly_digest_browse(date,uuid,boolean,text)','execute');
  assert not has_function_privilege('anon','weekly_digest_browse(date,uuid,boolean,text)','execute');
  delete from age_confirmations where user_id=md5('visible')::uuid;
  assert not exists(select from weekly_digest_browse(w,rid,true,null));
  insert into age_confirmations values(md5('visible')::uuid);
  insert into blocks values(md5('visible')::uuid,rid);
  assert not exists(select from weekly_digest_browse(w,rid,true,null));
  delete from blocks where blocker_id=md5('visible')::uuid;
  assert (select activity_emails and last_new_member_email_at is not null from notification_preferences where id=rid);
  delete from digest_private.editions;
  insert into profiles(id,topics) select md5('reader'||i)::uuid,'{a}' from generate_series(1,200) i;
  insert into auth.users select id,'fixture@example.invalid',now() from profiles
    where id in (select md5('reader'||i)::uuid from generate_series(1,200) i);
  insert into age_confirmations select id from auth.users where id<>rid;
  update notification_preferences set last_new_member_email_at=null where id=rid;
  ed := weekly_digest_open(true,keys);
  assert ed->>'candidates'='201' and jsonb_array_length(ed->'ids')=200;
  assert ed=weekly_digest_open(true,keys);
  update digest_private.claims set accepted=true where recipient=(ed->'ids'->>0)::uuid;
  assert jsonb_array_length(weekly_digest_open(true,keys)->'ids')=200;
  assert (weekly_digest_open(true,keys)->>'cutoff')::timestamptz=cutoff;
  -- A superseded edition cannot dispatch, even if a previous worker resumes.
  insert into digest_private.editions(week,cutoff,topics,candidates)
    values(w-7,cutoff-interval '7 days',keys,1);
  insert into digest_private.claims(week,recipient,lease_until)
    values(w-7,rid,now()-interval '167 hours');
  assert (weekly_digest_open(true,keys)->>'week')::date=w;
  assert weekly_digest_read(w-7,rid,true) is null;
  assert weekly_digest_claim(w-7,rid,true,d,'prior')='skipped';
  assert digest_private.cooling_down(w,rid);
  update digest_private.claims set accepted=false where week=w and recipient=rid;
  d:=weekly_digest_read(w,rid,true);
  assert d is not null;
  assert weekly_digest_claim(w,rid,true,d,'new-edition')='skipped';
  update digest_private.claims set lease_until=now()-interval '169 hours',accepted_at=now()-interval '167 hours'
    where week=w-7 and recipient=rid;
  assert digest_private.cooling_down(w,rid);
  update digest_private.claims set accepted_at=now()-interval '168 hours' where week=w-7 and recipient=rid;
  assert not digest_private.cooling_down(w,rid);
end $$;
