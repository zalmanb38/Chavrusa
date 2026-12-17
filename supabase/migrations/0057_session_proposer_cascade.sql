-- Migration 0057 (release 2026-12-17).
-- Source: ACCOUNT-PRIVACY-01.
--
-- Defect: study_sessions.proposed_by references profiles(id) with the default
-- NO ACTION. Deleting a login (admin "delete account" today, self-service later)
-- cascades auth.users -> profiles -> connect_requests -> study_sessions, but the
-- NO ACTION check on proposed_by fires first and aborts the whole delete with
-- error 23503 for any member who ever proposed a session.
--
-- Fix: make proposed_by cascade like every other member reference. The proposer is
-- always one of the two participants (insert policy), so the session's connect
-- request is removed by the same delete anyway; no other member's data is lost
-- that was not already lost.
begin;
set local lock_timeout = '5s';

alter table public.study_sessions
  drop constraint study_sessions_proposed_by_fkey,
  add constraint study_sessions_proposed_by_fkey
    foreign key (proposed_by) references public.profiles(id) on delete cascade;

commit;
