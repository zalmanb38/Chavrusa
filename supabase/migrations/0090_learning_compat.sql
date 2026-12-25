-- 0090 (number chosen 25 Dec 2026: main ends 0089; 0087 proposed, 0088 held, 0084/0085 held in PR #240 — RE-CHECK before applying) —
-- Private learning compatibility answers (LEARNING-COMPAT-01). PROPOSED, NOT APPLIED. Do not run without Zalman's approval and an Opus-level RLS review.
-- Never readable by another member or by a client other than the owner. Same pattern as 0064/0089: owner-only RLS, no insert/update grant,
-- writes through SECURITY DEFINER functions. Ranking reads go through a service-role-only function used by the Suggested server page.
-- Export and "delete everything" are handled by the app routes (own-row select/delete under RLS), so this migration re-declares NO
-- existing function and cannot clash with 0089's learning_export/learning_delete_all. Account deletion cascades by foreign key.
-- Activation (separate approval): set LEARNING_COMPAT=1 in the server environment and redeploy. LEARNING_COMPAT_BADGES stays unset until wording is approved.
-- Rollback: unset LEARNING_COMPAT, then (only before real answers exist) drop the three functions and the two tables.

begin;
set local lock_timeout = '5s';

create table if not exists public.learning_compat (
  member_id      uuid primary key references public.profiles(id) on delete cascade,   -- account deletion cascades
  schema_version smallint not null default 1,
  answers        jsonb    not null,
  updated_at     timestamptz not null default now(),
  constraint learning_compat_size check (pg_column_size(answers) <= 8192 and jsonb_typeof(answers) = 'object')
);
alter table public.learning_compat enable row level security;

revoke all on public.learning_compat from public, anon, authenticated;
grant select, delete on public.learning_compat to authenticated;      -- own row only, by the policies below
drop policy if exists learning_compat_owner_select on public.learning_compat;
create policy learning_compat_owner_select on public.learning_compat for select to authenticated using (member_id = (select auth.uid()));
drop policy if exists learning_compat_owner_delete on public.learning_compat;
create policy learning_compat_owner_delete on public.learning_compat for delete to authenticated using (member_id = (select auth.uid()));
-- Deliberately NO insert/update policy or grant: a direct write by anyone is refused.
-- Deliberately NO admin policy: admins do not read private answers (see the 0086 admin-RLS trap in notifications-security-review.md).

-- Save throttle, kept apart from the answers so Clear (or a direct delete) cannot reset it. No client grants; cascades with the account.
create table if not exists public.learning_compat_throttle (
  member_id uuid primary key references public.profiles(id) on delete cascade,
  last_at   timestamptz not null default now(),
  day       date not null default current_date,
  n         integer not null default 0
);
alter table public.learning_compat_throttle enable row level security;
revoke all on public.learning_compat_throttle from public, anon, authenticated;

-- Save: validates shape and size only (the closed vocabulary lives in app code, so adding a Mefaresh needs no migration).
create or replace function public.learning_compat_save(p_answers jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not private.may_interact() then raise exception 'not_allowed' using errcode = '42501'; end if;   -- suspended / unconfirmed members
  if jsonb_typeof(p_answers) is distinct from 'object' or (p_answers->>'v') is distinct from '1' or pg_column_size(p_answers) > 8192 then raise exception 'bad_answers' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('learning_compat:' || me::text, 0));
  -- probe limiter: one save a minute and 20 a day per member, counted outside the answers row (Clear cannot reset it)
  insert into public.learning_compat_throttle (member_id) values (me) on conflict (member_id) do nothing;
  if exists (select 1 from public.learning_compat_throttle t where t.member_id = me and (t.last_at > now() - interval '1 minute' and t.n > 0
        or t.day = current_date and t.n >= 20)) then raise exception 'too_fast' using errcode = '54000'; end if;
  update public.learning_compat_throttle t set last_at = now(), day = current_date, n = case when t.day = current_date then t.n + 1 else 1 end where t.member_id = me;
  insert into public.learning_compat (member_id, answers) values (me, p_answers)
  on conflict (member_id) do update set answers = excluded.answers, updated_at = now();
end $$;

create or replace function public.learning_compat_clear() returns void language sql security definer set search_path = '' as
$$ delete from public.learning_compat where member_id = auth.uid(); $$;

-- Matching read: SERVICE ROLE ONLY. The Suggested server page calls it, scores in TypeScript and sends the browser a tier per card, nothing else.
create or replace function public.learning_compat_rows_for(p_viewer uuid, p_ids uuid[])
returns table (member_id uuid, answers jsonb) language sql security definer set search_path = '' stable as
$$ select c.member_id, c.answers from public.learning_compat c
   join public.profiles p on p.id = c.member_id
   where c.member_id = any (array_cat(array[p_viewer], p_ids[1:200]))
     and not p.suspended $$;

revoke all on function public.learning_compat_rows_for(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.learning_compat_rows_for(uuid, uuid[]) to service_role;
revoke all on function public.learning_compat_save(jsonb), public.learning_compat_clear() from public, anon;
grant execute on function public.learning_compat_save(jsonb), public.learning_compat_clear() to authenticated;

commit;
-- Rollback: drop table public.learning_compat_throttle; drop function public.learning_compat_rows_for(uuid,uuid[]), public.learning_compat_save(jsonb), public.learning_compat_clear(); drop table public.learning_compat;
