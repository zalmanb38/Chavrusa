-- Subject-specific connect requests.
--
-- A member can say which subjects they would like to learn with the
-- person they are asking. The subjects ride on the request row as a
-- snapshot of what was on screen when it was sent: nothing here ever
-- writes to either member's profile, and a later profile change never
-- rewrites an old request.
--
-- Additive and backward compatible. Every existing row gets '{}', which
-- the app reads as "no specific subject", and a client that does not
-- send the column keeps working exactly as before.
--
-- Subject keys are the app's TOPIC_KEYS (text, not an enum). A request may
-- name only a key that is BOTH on the allowed list below AND currently
-- listed by the recipient on a profile the sender may see. The allowed
-- list matters on its own: profiles.topics is free text a member can
-- write directly, so "the recipient lists it" alone would let anyone
-- plant a made-up key on their own profile and then have it accepted as
-- a request subject. Adding a subject to the site now needs a one-line
-- insert into request_subject_keys (scripts/test-connect-subjects.mjs
-- fails until it is there); retired subjects can simply stay.

create table if not exists public.request_subject_keys (
  key text primary key check (key ~ '^[A-Za-z]{2,30}$' and key <> 'other')
);

alter table public.request_subject_keys enable row level security;

drop policy if exists "Anyone signed in can read the subject keys" on public.request_subject_keys;
create policy "Anyone signed in can read the subject keys"
  on public.request_subject_keys for select
  to authenticated
  using (true);

-- No insert/update/delete policies: only a migration changes this list.
-- (RLS does not cover TRUNCATE, so that is revoked outright.)
revoke insert, update, delete, truncate on public.request_subject_keys from anon, authenticated;
insert into public.request_subject_keys (key) values
  ('chumash'), ('gemara'), ('dafYomi'), ('chassidus'), ('mishnah'),
  ('tanya'), ('halacha'), ('rambam'), ('rambamYomi'), ('maamorim'),
  ('sichos'), ('novi'), ('shaarHabitachon'), ('chovosHalevavos'),
  ('chitas'), ('mesillasYesharim'), ('parsha'), ('smicha')
on conflict do nothing;
--
-- Limits, kept in one place so the column, the trigger and the app agree:
--   at most 8 subjects per request,
--   each key 2-30 ASCII letters (the longest real key is 16),
--   one dimension, no NULL elements.
-- The column CHECK enforces the shape on its own, so a write that skips
-- the trigger still cannot store anything but a short list of plain keys.
-- (It tests the array's text form, in which an element containing a
-- comma, quote, space or brace is always quoted, so it cannot pass as
-- two keys.)

alter table public.connect_requests
  add column if not exists topics text[] not null default '{}';

alter table public.connect_requests
  drop constraint if exists connect_requests_topics_size;
alter table public.connect_requests
  add constraint connect_requests_topics_size
  check (
    cardinality(topics) <= 8
    and coalesce(array_ndims(topics), 1) = 1
    and array_position(topics, null) is null
    and topics::text ~ '^\{([A-Za-z]{2,30}(,[A-Za-z]{2,30})*)?\}$'
  );

-- Validates the subjects of a new request.
--
-- Every failure raises the SAME message, whatever the cause. A caller
-- must not be able to tell a stale subject from a hidden, suspended or
-- blocking recipient: the error would otherwise say something about a
-- profile they may not be allowed to see. The visibility conditions
-- below mirror the profile select policy (0011), and the block is
-- looked up for auth.uid() rather than for the requester_id the caller
-- wrote, which would turn this into a way to ask whether someone else
-- is blocked. BEFORE triggers run ahead of the insert policy, so the
-- caller must also BE the requester: anon (no auth.uid()) and a forged
-- requester_id are refused here with the same message, otherwise the
-- difference between this error and the policy's would be an oracle for
-- other people's blocks and subjects. Only the service role and the
-- table owner, which carry no JWT subject, may name the requester.
create or replace function public.validate_connect_request_topics()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_listed text[];
  v_key text;
begin
  -- The common case, and every request that predates this column.
  if new.topics is null or cardinality(new.topics) = 0 then
    new.topics := '{}';
    return new;
  end if;

  if v_actor is null then
    if current_setting('role', true) in ('anon', 'authenticated') then
      raise exception 'invalid_connect_subjects' using errcode = '22023';
    end if;
    v_actor := new.requester_id;
  elsif v_actor is distinct from new.requester_id then
    raise exception 'invalid_connect_subjects' using errcode = '22023';
  end if;

  if cardinality(new.topics) > 8 or array_ndims(new.topics) <> 1 then
    raise exception 'invalid_connect_subjects' using errcode = '22023';
  end if;

  foreach v_key in array new.topics loop
    if v_key is null
       or v_key !~ '^[A-Za-z]{2,30}$'
       or v_key = 'other' then
      raise exception 'invalid_connect_subjects' using errcode = '22023';
    end if;
  end loop;

  -- No duplicates.
  if (select count(distinct k) from unnest(new.topics) as k)
       <> cardinality(new.topics) then
    raise exception 'invalid_connect_subjects' using errcode = '22023';
  end if;

  -- Only keys on the allowed list, however they got onto a profile.
  if exists (
    select 1 from unnest(new.topics) as k
    where k not in (select key from public.request_subject_keys)
  ) then
    raise exception 'invalid_connect_subjects' using errcode = '22023';
  end if;

  -- Only subjects the recipient lists now, on a profile this caller can
  -- see (active, not suspended, not blocking them).
  select p.topics
    into v_listed
  from public.profiles p
  where p.id = new.recipient_id
    and p.is_active = true
    and p.suspended = false
    and not exists (
      select 1 from public.blocks b
      where b.blocker_id = p.id and b.blocked_id = v_actor
    );

  if v_listed is null or not (new.topics <@ v_listed) then
    raise exception 'invalid_connect_subjects' using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_connect_request_topics()
  from public, anon, authenticated;

drop trigger if exists connect_requests_validate_topics on public.connect_requests;
create trigger connect_requests_validate_topics
  before insert on public.connect_requests
  for each row
  execute function public.validate_connect_request_topics();

-- The subjects, like the participants, never change once a request
-- exists. 0025's guard already covers the participants; this is that
-- function with one more column. Admins resolving a request and
-- recipients answering it both go through UPDATE, and neither has any
-- reason to touch the subjects.
create or replace function public.guard_connect_request_parties()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null
     and (new.requester_id is distinct from old.requester_id
          or new.recipient_id is distinct from old.recipient_id) then
    raise exception 'A request''s participants cannot be changed'
      using errcode = '42501';
  end if;
  if auth.uid() is not null
     and new.topics is distinct from old.topics then
    raise exception 'A request''s subjects cannot be changed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_connect_request_parties()
  from public, anon, authenticated;
