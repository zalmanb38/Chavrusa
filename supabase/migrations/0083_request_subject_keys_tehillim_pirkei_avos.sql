-- 0083 PROPOSED, NOT APPLIED. Do not run without Zalman's approval. Number chosen 2026-12-23 against main/release-next
-- (last file 0081; 0082 reserved for session reminders): re-check before applying.
--
-- What it does: adds the two new subjects "tehillim" and "pirkeiAvos" (TOPIC_KEYS, 21 subjects) to the list of keys a
-- Connect Request may carry (public.request_subject_keys, created in 0047). Nothing else: no column, policy, grant,
-- function or existing row changes. Profiles store subjects as free text[] and need no change.
--
-- Order: apply this BEFORE the release that ships the new subjects. It is harmless on its own. Without it, a member who
-- ticks Tehillim or Pirkei Avos on a request would see the request rejected by the database.
-- Safe to re-run. Reversible: delete from public.request_subject_keys where key in ('tehillim','pirkeiAvos');
-- (first remove either key from any connect_requests.topics that holds it).
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
begin
  if to_regclass('public.request_subject_keys') is null then
    raise exception 'request_subject_keys is missing: migration 0047 is not applied';
  end if;
end $$;

insert into public.request_subject_keys (key) values ('tehillim'), ('pirkeiAvos')
on conflict do nothing;

commit;
