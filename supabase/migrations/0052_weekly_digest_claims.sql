-- Freeze each due Sunday and its candidate set. Page claims without shifting the period.
begin;

create schema digest_private;
revoke all on schema digest_private from public, anon, authenticated;
create table digest_private.editions (
  week date primary key,
  cutoff timestamptz not null,
  topics text[] not null,
  candidates integer not null default 0,
  missed_weeks integer
);
create table digest_private.claims (
  week date references digest_private.editions on delete cascade,
  recipient uuid references public.profiles on delete cascade,
  primary key (week, recipient),
  fingerprint text,
  first_attempt timestamptz,
  accepted_at timestamptz,
  lease_until timestamptz,
  invalidated boolean not null default false,
  accepted boolean not null default false
);
revoke all on all tables in schema digest_private from public, anon, authenticated;

create table digest_private.recommendations (
  week date, recipient uuid, newcomer uuid references public.profiles on delete cascade,
  topic text, primary key(week,recipient,newcomer,topic),
  foreign key(week,recipient) references digest_private.claims on delete cascade
);
revoke all on digest_private.recommendations from public, anon, authenticated;

create function digest_private.matches(p_phone boolean,p_cutoff timestamptz,p_id uuid,p_topics text[])
returns table(recipient_id uuid,newcomer uuid,topic text)
language sql stable set search_path = '' as $$
  with visible as (
    select id, name, preference, languages, array_remove(topics, 'other') as topics, created_at
    from public.profiles
    where is_active and is_looking and not suspended and name <> ''
      and (not p_phone or phone_verified)
  )
  select distinct r.id,n.id,t.topic
  from visible r
  join auth.users u on u.id = r.id and u.email_confirmed_at is not null and u.email <> ''
    and u.deleted_at is null and (u.banned_until is null or u.banned_until < now())
  join public.age_confirmations age on age.user_id = r.id
  left join public.notification_preferences np on np.id = r.id
  join visible n on n.id <> r.id and n.topics && r.topics
    and n.languages && r.languages
    and n.preference in ('remote','in_person','both') and r.preference in ('remote','in_person','both')
    and (r.preference=n.preference or 'both' in (r.preference,n.preference))
    and n.created_at > p_cutoff - interval '7 days'
    and n.created_at <= p_cutoff
  join public.age_confirmations newcomer_age on newcomer_age.user_id=n.id
  cross join lateral unnest(n.topics) t(topic)
  where (p_id is null or r.id = p_id) and coalesce(np.new_member_emails,true)
    and t.topic = any(r.topics) and t.topic = any(p_topics)
    and not exists (select from public.blocks b
      where (b.blocker_id,b.blocked_id) in ((r.id,n.id),(n.id,r.id)))
$$;

create function digest_private.content(p_phone boolean, p_cutoff timestamptz, p_id uuid, p_topics text[])
returns table(recipient_id uuid, email text, profile_name text, languages text[], new_member_count bigint, shared_topics text[])
language sql stable set search_path = '' as $$
  select r.id, u.email::text, nullif(btrim(r.name),''), r.languages,
    count(distinct m.newcomer), array_agg(distinct m.topic order by m.topic)
  from digest_private.matches(p_phone,p_cutoff,p_id,p_topics) m
  join public.profiles r on r.id=m.recipient_id
  join auth.users u on u.id=r.id
  group by r.id,u.email,r.name,r.languages
$$;

-- The lease bounds the last possible provider acceptance after a lost response.
create function digest_private.cooling_down(p_week date,p_id uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(select from digest_private.claims c where c.recipient=p_id and c.week<>p_week
    and greatest(c.accepted_at,c.lease_until) > now()-interval '168 hours')
    or exists(select from public.notification_preferences n where n.id=p_id
      and n.last_new_member_email_at > now()-interval '168 hours')
$$;

create function public.weekly_digest_open(p_phone boolean,p_topics text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  -- Shift the week boundary to Sunday 15:00 UTC, including across DST.
  shifted date := ((now() at time zone 'UTC') - interval '15 hours')::date;
  due date := shifted - extract(dow from shifted)::int;
  w date;
  cutoff_at timestamptz := (due + time '15:00') at time zone 'UTC';
begin
  perform pg_advisory_xact_lock(520052);
  -- Replace expired unsent editions with the current fixed seven-day window.
  w := due;
    insert into digest_private.editions(week,cutoff,topics,missed_weeks)
      select w,cutoff_at,p_topics,(w-max(week))/7-1 from digest_private.editions where week<w
      on conflict do nothing;
    if found then
      delete from digest_private.editions where week < w - 14;
      insert into digest_private.claims(week,recipient)
        select w,recipient_id from digest_private.content(p_phone,cutoff_at,null,p_topics);
      update digest_private.editions set candidates =
        (select count(*) from digest_private.claims where week=w) where week=w;
    end if;
  return (select jsonb_build_object('week',w,'cutoff',e.cutoff,'missedWeeks',e.missed_weeks,'candidates',e.candidates,
    'pending',(select count(*) from digest_private.claims where week=w and not accepted and not invalidated),
    'ids',coalesce((select jsonb_agg(batch.recipient order by batch.recipient) from
      (select recipient from digest_private.claims where week=w and not accepted and not invalidated
        and not digest_private.cooling_down(w,recipient)
        and (lease_until is null or lease_until <= now())
        order by first_attempt nulls first, recipient limit 200) batch),'[]'::jsonb))
    from digest_private.editions e where e.week=w);
end $$;

create function public.weekly_digest_read(p_week date,p_id uuid,p_phone boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(d) from digest_private.claims c
  join digest_private.editions e using(week)
  cross join lateral digest_private.content(p_phone,e.cutoff,c.recipient,e.topics) d
  where c.week=p_week and now() < e.cutoff + interval '168 hours' and c.recipient=p_id and not c.accepted and not c.invalidated
$$;

create function public.weekly_digest_claim(p_week date,p_id uuid,p_phone boolean,
  p_content jsonb,p_fingerprint text) returns text
language plpgsql security definer set search_path = '' as $$
declare c digest_private.claims%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,52));
  select * into c from digest_private.claims where week=p_week and recipient=p_id for update;
  if not found or c.accepted or c.invalidated then return 'skipped'; end if;
  if not exists (select from digest_private.editions where week=p_week
      and now() < cutoff + interval '168 hours') then return 'skipped'; end if;
  if digest_private.cooling_down(p_week,p_id) then return 'skipped'; end if;
  if c.first_attempt is not null and (clock_timestamp() >= c.first_attempt + interval '23 hours 55 minutes'
    or c.fingerprint is distinct from p_fingerprint) then
    update digest_private.claims set invalidated=true where week=p_week and recipient=p_id;
    return 'uncertain';
  end if;
  if p_content is null or public.weekly_digest_read(p_week,p_id,p_phone) is distinct from p_content then
    update digest_private.claims set invalidated=true where week=p_week and recipient=p_id;
    return 'skipped';
  end if;
  if c.lease_until > clock_timestamp() then return 'skipped'; end if;
  if c.first_attempt is null then
    insert into digest_private.recommendations
      select p_week,p_id,m.newcomer,m.topic from digest_private.editions e
      cross join lateral digest_private.matches(p_phone,e.cutoff,p_id,e.topics) m
      where e.week=p_week;
  elsif exists (
    with live as (select m.newcomer,m.topic from digest_private.editions e
      cross join lateral digest_private.matches(p_phone,e.cutoff,p_id,e.topics) m where e.week=p_week),
    original as (select newcomer,topic from digest_private.recommendations
      where week=p_week and recipient=p_id)
    (select * from live except select * from original)
    union all (select * from original except select * from live)
  ) then
    update digest_private.claims set invalidated=true where week=p_week and recipient=p_id;
    return 'uncertain';
  end if;
  update digest_private.claims set fingerprint=p_fingerprint,
    first_attempt=coalesce(first_attempt,clock_timestamp()),lease_until=clock_timestamp()+interval '2 minutes'
    where week=p_week and recipient=p_id;
  return 'claimed';
end $$;

create function public.weekly_digest_accept(p_week date,p_id uuid,p_fingerprint text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update digest_private.claims set accepted=true,accepted_at=coalesce(accepted_at,clock_timestamp()) where week=p_week and recipient=p_id
    and fingerprint=p_fingerprint;
  if not found then return false; end if;
  insert into public.notification_preferences(id,last_new_member_email_at)
    select p_id,cutoff from digest_private.editions where week=p_week
    on conflict (id) do update set last_new_member_email_at=greatest(
      public.notification_preferences.last_new_member_email_at,excluded.last_new_member_email_at);
  return true;
end $$;

-- Only server code supplies the authenticated viewer and current phone policy.
create function public.weekly_digest_browse(p_week date,p_viewer uuid,p_phone boolean,p_topic text)
returns setof public.profiles language sql stable security definer set search_path='' as $$
  select n.* from public.profiles n where exists (
    select from digest_private.claims c join digest_private.editions e using(week)
    cross join lateral digest_private.matches(p_phone,e.cutoff,c.recipient,e.topics) m
    join digest_private.recommendations s on s.week=e.week and s.recipient=m.recipient_id
      and s.newcomer=m.newcomer and s.topic=m.topic
    where c.week=p_week and now() < e.cutoff + interval '504 hours'
      and c.recipient=p_viewer and c.accepted and m.newcomer=n.id
      and (p_topic is null or m.topic=p_topic))
$$;
revoke all on function public.weekly_digest_browse(date,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.weekly_digest_browse(date,uuid,boolean,text) to service_role;

-- Remember intervening reversals without keeping a history of people or subjects.
create function digest_private.invalidate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='age_confirmations' then
    update digest_private.claims set invalidated=true where not accepted and (recipient=old.user_id or exists
      (select from digest_private.recommendations s where s.week=claims.week
       and s.recipient=claims.recipient and s.newcomer=old.user_id));
  elsif tg_table_name='blocks' then
    update digest_private.claims set invalidated=true where not accepted
      and recipient in (new.blocker_id,new.blocked_id);
  elsif tg_table_name='profiles' and tg_name='digest_visibility' then
    -- A changed newcomer may have contributed to several aggregates. Suppress
    -- outstanding retries conservatively without retaining contributor identities.
    update digest_private.claims c set invalidated=true where not accepted
      and (recipient=new.id or (
        c.first_attempt is not null and old.created_at > ((c.week + time '15:00') at time zone 'UTC') - interval '7 days'
        and old.created_at <= ((c.week + time '15:00') at time zone 'UTC') and exists (
          select from public.profiles r where r.id=c.recipient
            and array_remove(r.topics,'other') && old.topics
        )
      ));
  else
    update digest_private.claims set invalidated=true where not accepted and recipient=new.id;
  end if;
  return null;
end $$;
create trigger digest_age after delete on public.age_confirmations
  for each row execute function digest_private.invalidate();
create trigger digest_block after insert or update on public.blocks
  for each row execute function digest_private.invalidate();
create trigger digest_preference after insert or update on public.notification_preferences
  for each row when (not new.new_member_emails) execute function digest_private.invalidate();
create trigger digest_visibility after update on public.profiles for each row
  when ((old.is_active,old.is_looking,old.suspended,old.phone_verified,old.name,old.topics,old.preference,old.languages)
    is distinct from (new.is_active,new.is_looking,new.suspended,new.phone_verified,new.name,new.topics,new.preference,new.languages))
  execute function digest_private.invalidate();

create trigger digest_address after update of email,email_confirmed_at,deleted_at,banned_until on auth.users for each row
  when ((old.email,old.email_confirmed_at,old.deleted_at,old.banned_until) is distinct from (new.email,new.email_confirmed_at,new.deleted_at,new.banned_until))
  execute function digest_private.invalidate();

revoke all on all functions in schema digest_private from public, anon, authenticated;
revoke all on function public.weekly_digest_open(boolean,text[]) from public, anon, authenticated;
grant execute on function public.weekly_digest_open(boolean,text[]) to service_role;
revoke all on function public.weekly_digest_read(date,uuid,boolean) from public, anon, authenticated;
grant execute on function public.weekly_digest_read(date,uuid,boolean) to service_role;
revoke all on function public.weekly_digest_claim(date,uuid,boolean,jsonb,text) from public, anon, authenticated;
grant execute on function public.weekly_digest_claim(date,uuid,boolean,jsonb,text) to service_role;
revoke all on function public.weekly_digest_accept(date,uuid,text) from public, anon, authenticated;
grant execute on function public.weekly_digest_accept(date,uuid,text) to service_role;
commit;
