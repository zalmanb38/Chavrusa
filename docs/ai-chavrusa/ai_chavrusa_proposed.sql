-- AI Learning Chavrusa: consent, usage ledger and spending cap.
-- PROPOSED, NOT A MIGRATION: lives in docs/ so it is not applied by accident.
-- To release: copy to supabase/migrations/<next free number>_ai_chavrusa.sql
-- (check main and open PRs for the number first), then apply via Zalman's
-- local Claude Code. Nothing in the app calls these objects until
-- AI_CHAVRUSA_ENABLED=true, and the route fails closed if they are missing.
--
-- Stores NO question text and NO answer text. Only counts and cost.

create table public.ai_chavrusa_consent (
  member_id uuid primary key references auth.users (id) on delete cascade,
  consented_at timestamptz not null default now()
);
alter table public.ai_chavrusa_consent enable row level security;
create policy ai_consent_select_own on public.ai_chavrusa_consent
  for select to authenticated using (member_id = auth.uid());
create policy ai_consent_insert_own on public.ai_chavrusa_consent
  for insert to authenticated with check (member_id = auth.uid());
create policy ai_consent_delete_own on public.ai_chavrusa_consent
  for delete to authenticated using (member_id = auth.uid());
revoke all on public.ai_chavrusa_consent from anon, authenticated;
grant select, insert, delete on public.ai_chavrusa_consent to authenticated;
grant all on public.ai_chavrusa_consent to service_role;

create table public.ai_chavrusa_usage (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  estimate_micros bigint not null check (estimate_micros > 0),
  -- Provisionally the estimate; lowered to the real cost when settled.
  cost_micros bigint not null check (cost_micros >= 0),
  input_tokens integer,
  output_tokens integer,
  outcome text
);
create index ai_chavrusa_usage_member_time on public.ai_chavrusa_usage (member_id, created_at desc);
create index ai_chavrusa_usage_time on public.ai_chavrusa_usage (created_at);
alter table public.ai_chavrusa_usage enable row level security;
-- A member may read (export) their own rows; nobody can write except through the functions below.
create policy ai_usage_select_own on public.ai_chavrusa_usage
  for select to authenticated using (member_id = auth.uid());
revoke all on public.ai_chavrusa_usage from anon, authenticated;
grant select on public.ai_chavrusa_usage to authenticated;
grant all on public.ai_chavrusa_usage to service_role;

-- Reserve the worst-case cost of one call BEFORE it is made, serialized so
-- concurrent calls cannot overshoot the monthly cap.
create function public.ai_chavrusa_reserve(
  p_member uuid,
  p_estimate_micros bigint,
  p_hourly integer,
  p_daily integer,
  p_month_cap_micros bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_month_start timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  v_spent bigint;
begin
  if p_member is null or p_estimate_micros is null or p_estimate_micros <= 0
     or p_hourly <= 0 or p_daily <= 0 or p_month_cap_micros <= 0 then
    raise exception 'invalid arguments';
  end if;

  perform pg_advisory_xact_lock(hashtext('ai_chavrusa_budget'));

  if not exists (select 1 from public.ai_chavrusa_consent where member_id = p_member) then
    return jsonb_build_object('denied', 'no_consent');
  end if;
  if (select count(*) from public.ai_chavrusa_usage
        where member_id = p_member and created_at > now() - interval '1 hour') >= p_hourly then
    return jsonb_build_object('denied', 'member_hourly');
  end if;
  if (select count(*) from public.ai_chavrusa_usage
        where member_id = p_member and created_at > now() - interval '1 day') >= p_daily then
    return jsonb_build_object('denied', 'member_daily');
  end if;
  select coalesce(sum(cost_micros), 0) into v_spent
    from public.ai_chavrusa_usage where created_at >= v_month_start;
  if v_spent + p_estimate_micros > p_month_cap_micros then
    return jsonb_build_object('denied', 'monthly_cap');
  end if;

  insert into public.ai_chavrusa_usage (member_id, estimate_micros, cost_micros)
    values (p_member, p_estimate_micros, p_estimate_micros)
    returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

-- Record what the call really cost (never more than was reserved).
create function public.ai_chavrusa_settle(
  p_id uuid,
  p_input_tokens integer,
  p_output_tokens integer,
  p_cost_micros bigint,
  p_outcome text
) returns void
language sql
security definer
set search_path = ''
as $$
  update public.ai_chavrusa_usage
     set cost_micros = least(greatest(p_cost_micros, 0), estimate_micros),
         input_tokens = greatest(p_input_tokens, 0),
         output_tokens = greatest(p_output_tokens, 0),
         outcome = left(p_outcome, 40),
         settled_at = now()
   where id = p_id and settled_at is null;
$$;

revoke all on function public.ai_chavrusa_reserve(uuid, bigint, integer, integer, bigint) from public, anon, authenticated;
revoke all on function public.ai_chavrusa_settle(uuid, integer, integer, bigint, text) from public, anon, authenticated;
grant execute on function public.ai_chavrusa_reserve(uuid, bigint, integer, integer, bigint) to service_role;
grant execute on function public.ai_chavrusa_settle(uuid, integer, integer, bigint, text) to service_role;
