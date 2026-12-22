-- 0080: aggregate monthly totals of advertising visits and completed registrations. NOT APPLIED; needs Zalman's approval.
-- Numbers: 0076, 0077 and 0079 are applied. 0078 is reserved for the AI Chavrusa policy fix.
-- Depends only on 0048 (schema private), 0049 (age_confirmations) and is_admin(). Independent of 0076 to 0079.
-- Inert on its own: nothing calls it until the site is given ATTRIBUTION_START.
--
-- What is stored: how many, per calendar month (UTC), per advertising source. Nothing about who.
--   * No visitor id, IP address, browser, page history or time of day.
--   * A registration's source is added to a total and to nothing else. It is never written beside an account.
--   * attribution_counted says only THAT an account was counted, so it is not counted twice. It has no source and no
--     date. It goes with the account, or once the account is over 8 days old and so too old to be counted at all.
-- Preflight: none (new objects). Re-runnable. Rollback: docs/operations/rollbacks/0080-rollback.sql

create table if not exists public.attribution_visits (
  month   date not null check (month = date_trunc('month', month)::date),
  source  text not null check (source ~ '^[a-z0-9-]{1,40}$'),
  medium  text not null check (medium ~ '^[a-z0-9-]{1,40}$'),
  content text not null check (content ~ '^[a-z0-9-]{1,40}$'),
  visits  integer not null default 0 check (visits >= 0),
  primary key (month, source, medium, content)
);
create table if not exists public.attribution_registrations (
  month         date not null check (month = date_trunc('month', month)::date),
  source        text not null check (source ~ '^[a-z0-9-]{1,40}$'),
  registrations integer not null default 0 check (registrations >= 0),
  primary key (month, source)
);
create table if not exists public.attribution_counted (
  user_id uuid primary key references auth.users(id) on delete cascade
);
-- One row: a site-wide limit per minute, so a script cannot run a total up quickly. It counts requests, not people.
create table if not exists public.attribution_limit (
  only_row     boolean primary key default true check (only_row),
  minute_start timestamptz not null default date_trunc('minute', now()),
  in_minute    integer not null default 0,
  held_back    integer not null default 0
);
insert into public.attribution_limit default values on conflict do nothing;

comment on table public.attribution_counted is
  'Accounts already added to a registration total. Never holds the source. Deleted once the account is over 8 days old, by the next count.';

-- Nobody reads or writes the tables directly, the server included. Only the functions below do.
alter table public.attribution_visits enable row level security;
alter table public.attribution_registrations enable row level security;
alter table public.attribution_counted enable row level security;
alter table public.attribution_limit enable row level security;
revoke all on public.attribution_visits, public.attribution_registrations, public.attribution_counted, public.attribution_limit
  from public, anon, authenticated, service_role;

-- Removes marks that are no longer needed. The rule is the account's own age, not when it was counted: an account is
-- countable for 7 days and its mark stays for 8, so no account can ever be both unmarked and countable again.
create or replace function private.attribution_tidy()
returns void language sql security definer set search_path = '' as $$
  delete from public.attribution_counted c using auth.users u where u.id = c.user_id and u.created_at < now() - interval '8 days';
$$;

-- Adds one visit. False when the minute's limit was reached (then it is added to held_back instead).
create or replace function public.attribution_add_visit(p_source text, p_medium text, p_content text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform private.attribution_tidy(); -- here too, so marks go on time even when nobody is registering
  update public.attribution_limit set
      in_minute    = case when minute_start = date_trunc('minute', now()) then in_minute + 1 else 1 end,
      minute_start = date_trunc('minute', now())
    where only_row -- Supabase's API refuses an update that has no "where"
    returning in_minute into n;
  if n > 60 then
    update public.attribution_limit set held_back = held_back + 1 where only_row;
    return false;
  end if;
  insert into public.attribution_visits as v (month, source, medium, content, visits)
  values (date_trunc('month', now() at time zone 'UTC')::date, p_source, p_medium, p_content, 1)
  on conflict (month, source, medium, content) do update set visits = v.visits + 1;
  return true;
end $$;

-- Adds one completed registration, once per account. Complete = the address is verified (Google counts as verified)
-- and the 18+ confirmation is recorded. p_from is when measuring began; older accounts are never counted.
create or replace function public.attribution_add_registration(p_user uuid, p_source text, p_from timestamptz)
returns text language plpgsql security definer set search_path = '' as $$
declare u record;
begin
  select created_at, email_confirmed_at into u from auth.users where id = p_user;
  if not found or p_from is null or u.created_at < p_from or u.created_at < now() - interval '7 days' then
    return 'not_eligible';
  end if;
  if u.email_confirmed_at is null
     or not exists (select 1 from public.age_confirmations a where a.user_id = p_user) then
    return 'not_yet';
  end if;
  perform private.attribution_tidy();
  insert into public.attribution_counted (user_id) values (p_user) on conflict do nothing;
  if not found then return 'already'; end if;
  insert into public.attribution_registrations as r (month, source, registrations)
  values (date_trunc('month', now() at time zone 'UTC')::date, p_source, 1)
  on conflict (month, source) do update set registrations = r.registrations + 1;
  return 'counted';
end $$;

-- The admin report. What protects a member lives here, not on the page, because an administrator can call this directly
-- and can also see when each member joined:
--   * Finished months only. Nothing moves while somebody joins, so nothing can be read from watching it.
--   * Every figure is rounded DOWN to a multiple of 5; 0 means "under 5", which includes none.
--   * Registrations are given for a month only when at least 5 of that month's came from somewhere other than the largest
--     source. Otherwise knowing who joined that month would be enough to tell where they came from. The whole month is
--     left out, not one source, so what is missing cannot be worked out from what remains.
--   * No totals across sources or months. The page adds up these same rounded figures, so comparing or subtracting
--     periods gives back only what is already shown.
-- section: 'source' (per month and source), 'ad' (per month and advertisement, visits only), 'held'.
create or replace function public.attribution_report()
returns table (section text, month date, source text, content text, visits integer, registrations integer)
language plpgsql stable security definer set search_path = '' as $$
declare this_month date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  with v as (select a.month m, a.source s, sum(a.visits)::integer n from public.attribution_visits a where a.month < this_month group by 1, 2),
       r as (select a.month m, a.source s, a.registrations n from public.attribution_registrations a where a.month < this_month),
       open_months as (select r.m from r group by r.m having sum(r.n) - max(r.n) >= 5),
       -- A source is listed for its visits, or for 5+ registrations. Being listed for fewer would itself say something.
       listed as (select v.m, v.s from v
                  union select r.m, r.s from r join open_months using (m) where r.n >= 5
                  union select x.m, 'direct' from (select v.m from v union select r.m from r) x)
  select 'source'::text, l.m, l.s, null::text, coalesce(v.n, 0) / 5 * 5,
         case when o.m is not null then coalesce(r.n, 0) / 5 * 5 end
    from listed l left join v using (m, s) left join r using (m, s) left join open_months o using (m)
  union all
  select 'ad', a.month, a.source, a.content, sum(a.visits)::integer / 5 * 5, null
    from public.attribution_visits a where a.month < this_month group by a.month, a.source, a.content
  union all
  select 'held', null, null, null, k.held_back, null from public.attribution_limit k where k.held_back > 0;
end $$;

revoke all on function private.attribution_tidy() from public, anon, authenticated, service_role;
revoke all on function public.attribution_add_visit(text, text, text) from public, anon, authenticated;
revoke all on function public.attribution_add_registration(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.attribution_report() from public, anon;
grant execute on function public.attribution_add_visit(text, text, text) to service_role;
grant execute on function public.attribution_add_registration(uuid, text, timestamptz) to service_role;
grant execute on function public.attribution_report() to authenticated;
