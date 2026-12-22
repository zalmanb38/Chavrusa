-- 0081 (number chosen on 2026-12-22 against main, which ends at 0079, with 0078 reserved for AI Chavrusa and 0080 proposed
-- elsewhere; re-check before applying) — Today's Learning: four more programs can be hidden by members.
-- PROPOSED, NOT APPLIED. Do not run without Zalman's approval.
--
-- What it does
--   Today's Learning gains Daf-a-Week, Yerushalmi Yomi, Arukh HaShulchan Yomi and 929 (verified against Sefaria's calendar
--   service, see docs/todays-learning-more-programs.md). Members hide programs through learning_programs_save(), whose
--   key list is private.learning_program_keys_ok(). That list and its size limit are widened from 10 to 14 keys here.
--   Nothing else changes: no table, no column, no policy, no grant, no existing row.
--
-- Safe to re-run. Existing rows (subsets of the old list) stay valid under the new function. Until it is applied the
-- feature still works for reading: the four programs show, and a member who tries to hide one of them gets the existing
-- "could not save" message.
-- Reversible: re-create the function with the 0076 list (any row that hid a new program must be fixed first).

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
begin
  if to_regprocedure('private.learning_program_keys_ok(text[])') is null then
    raise exception 'learning_programs_more_keys: migration 0076 is not applied';
  end if;
end $$;

-- Keep in step with PROGRAM_KEYS in src/lib/learning-center/programs.ts.
create or replace function private.learning_program_keys_ok(p_keys text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_keys is not null
     and cardinality(p_keys) <= 14
     and p_keys <@ array['chumash','tehillimMonthly','tehillimWeekly','tanya','hayomYom','rambam1','rambam3','seferHamitzvos','dafYomi','mishnahYomi','dafWeekly','yerushalmiYomi','arukhHaShulchanYomi','nine29']::text[]
     and cardinality(p_keys) = (select count(distinct k) from unnest(p_keys) as k)
$$;
revoke all on function private.learning_program_keys_ok(text[]) from public, anon;
grant execute on function private.learning_program_keys_ok(text[]) to authenticated, service_role;

commit;
