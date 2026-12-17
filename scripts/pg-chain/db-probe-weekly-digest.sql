-- Real-database probe of the weekly digest claim path with SYNTHETIC members
-- (throwaway DB only; no email is involved). Rolled back at the end.
\set ON_ERROR_STOP on
begin;
create temp table res(step text, val text); grant all on res to public;
do $$
declare
  shifted date := ((now() at time zone 'UTC') - interval '15 hours')::date;
  due date := shifted - extract(dow from shifted)::int;
  cutoff timestamptz := (due + time '15:00') at time zone 'UTC';
  a uuid := '00000000-0000-0000-0000-0000000000a1'; b uuid := '00000000-0000-0000-0000-0000000000b2';
  n uuid := '00000000-0000-0000-0000-0000000000c3';
  ed jsonb; c jsonb; r text; first_ids int;
begin
  insert into auth.users(id,email,email_confirmed_at) values
    (a,'a@example.test',now()),(b,'b@example.test',now()),(n,'n@example.test',now());
  insert into age_confirmations(user_id) values (a),(b),(n);
  update profiles set name='A', topics=array['gemara'], languages=array['English'], preference='remote',
    is_active=true, is_looking=true, created_at=cutoff - interval '40 days' where id in (a,b);
  update profiles set name='N', topics=array['gemara'], languages=array['English'], preference='remote',
    is_active=true, is_looking=true, created_at=cutoff - interval '2 days' where id = n;

  ed := public.weekly_digest_open(false, array['gemara']);
  first_ids := jsonb_array_length(ed->'ids');
  insert into res values ('recipients in first open', first_ids::text);
  insert into res values ('candidates', ed->>'candidates');

  c := public.weekly_digest_read((ed->>'week')::date, a, false);
  insert into res values ('content for A: new members', c->>'new_member_count');
  insert into res values ('content for newcomer', coalesce(public.weekly_digest_read((ed->>'week')::date, n, false)::text,'none'));

  r := public.weekly_digest_claim((ed->>'week')::date, a, false, c, 'fp1'); insert into res values ('first claim', r);
  r := public.weekly_digest_claim((ed->>'week')::date, a, false, c, 'fp1'); insert into res values ('second claim while leased', r);
  insert into res values ('accept', public.weekly_digest_accept((ed->>'week')::date, a, 'fp1')::text);
  r := public.weekly_digest_claim((ed->>'week')::date, a, false, c, 'fp1'); insert into res values ('claim after accepted', r);
  insert into res values ('A still pending in later open', ((public.weekly_digest_open(false, array['gemara'])->'ids') @> to_jsonb(a::text))::text);

  -- B opts out after the edition was frozen: its claim must be refused.
  insert into notification_preferences(id,new_member_emails) values (b,false)
    on conflict (id) do update set new_member_emails=false;
  c := public.weekly_digest_read((ed->>'week')::date, b, false);
  insert into res values ('opted-out B content', coalesce(c::text,'none'));
  r := public.weekly_digest_claim((ed->>'week')::date, b, false, c, 'fp2'); insert into res values ('claim for opted-out B', r);
end $$;
-- application roles cannot call any of it
set local role authenticated;
do $$ begin
  begin perform public.weekly_digest_open(false, array['gemara']); insert into res values ('authenticated can open','YES');
  exception when insufficient_privilege then insert into res values ('authenticated can open','no'); end;
end $$;
reset role;
select * from res order by 1;
do $$ declare g text; begin
  select string_agg(step||'='||val, '; ') into g from res;
  if (select val from res where step='recipients in first open') <> '2' then raise exception 'expected 2 recipients: %', g; end if;
  if (select val from res where step='content for A: new members') <> '1' then raise exception 'expected 1 newcomer: %', g; end if;
  if (select val from res where step='content for newcomer') <> 'none' then raise exception 'newcomer must not get a digest: %', g; end if;
  if (select val from res where step='first claim') <> 'claimed' then raise exception 'first claim: %', g; end if;
  if (select val from res where step='second claim while leased') <> 'skipped' then raise exception 'duplicate not prevented: %', g; end if;
  if (select val from res where step='accept') <> 'true' then raise exception 'accept: %', g; end if;
  if (select val from res where step='claim after accepted') <> 'skipped' then raise exception 'resend after accept: %', g; end if;
  if (select val from res where step='A still pending in later open') <> 'false' then raise exception 'A re-listed: %', g; end if;
  if (select val from res where step='claim for opted-out B') <> 'skipped' then raise exception 'opt-out not honoured: %', g; end if;
  if (select val from res where step='authenticated can open') <> 'no' then raise exception 'members can call digest functions'; end if;
end $$;
rollback;
select 'weekly digest DB probe passed' as result;
