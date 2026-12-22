# Production migration records, 2026-12-22 (0075 and 0077)

Project `pjlzngbaroswqgcvynro`, PostgreSQL 17.6. Both applied through the Supabase MCP `apply_migration`; both were additive. Self-delete, retention purge, digest and AI stay off. No other database change was made.

## 0075_confirmed_session_agreement
- Source: PR #191 at commit `41a5c442c5b8e8ccca334ae4677c5208a8134546`; SHA-256 (LF) `9075df422c66edb64f1b4ac2269820e18d582006abdb0d22b066e3ac8127898a` matched.
- Backup first: `C:\Users\zalma\ChavrusaBackups\2026-12-22_114208` (3888 items, 439 rows compared, 0 differences, portable copy verified).
- Preflight: no 0075 row; no `replaces_session_id`; triggers `study_sessions_guard_update`, `study_sessions_set_updated_at`; 0 study sessions.
- Rehearsal: offline PostgreSQL 17 copy of the 2026-12-18 backup; PR behaviour test 61 of 61.
- After: triggers `study_sessions_guard_move`, `_guard_update`, `_set_updated_at`, `_settle_move`; 0 rows with `replaces_session_id`; `authenticated` cannot execute the three guard and settle functions; both new indexes exist; one ledger row.
- Note: the comment header of the file was not part of the submitted statements.
- Rollback: `docs/operations/rollbacks/0075-rollback.sql` (reopens the vulnerability; needs separate authorization). Not used.

## 0077_notification_events (retained by the owner; no rollback)
- Source: `supabase/migrations/0077_notification_events.sql` on main at `f9246c6`; SHA-256 `ce363ee899c9a658c88a3ff4843dd121e198fab2e323dba713df23af74d29035`, 193 lines, matched.
- Backup: the 2026-12-22_114208 backup above (19 minutes old).
- Preflight: ledger ended at 0075; `replaces_session_id` present; no `notification_events`. No 0076 exists in the repo or ledger; 0077 depends only on 0075.
- Rehearsal: throwaway PostgreSQL 17, chain of 75 files including 0075, 0077 applied twice, probe printed NOTIFICATION-EVENTS PROBE OK.
- Applied as ledger version `20261222171305`, name `0077_notification_events`. Applied before the owner's "stop for confirmation" message arrived; the owner then chose to keep it.
- Verified in production: row security on; one policy (members read their own rows, SELECT); `authenticated` has SELECT only, `anon` nothing; `mark_notification_events_read` executable by `authenticated`, not `anon`; `purge_notification_events` by `service_role` only; `private.notify_other` by neither `anon` nor `authenticated`; triggers `ev_request_accepted`, `ev_series_change`, `ev_series_exception`, `ev_session_transition`; index `notification_events_connection`; table empty.
- Nothing is scheduled: no cron job, no flag, no email or text. Purge deletes nothing until something calls it.
- Rollback (not used): trailer at the end of the migration file.

## 0079_weekly_seder_agreement (applied 2026-12-22, owner-approved)
- Source: main at commit `0530fe2a65fc0db0acaa0b64e9079c9bfcb89334`; SHA-256 (LF) `2c214c07bea1491b7222a6cda1d71feb46f7e1761aa70baea44958b90e714d5d` matched; applied unchanged, comments included.
- Backup first: `C:\Users\zalma\ChavrusaBackups\2026-12-22_135306` (3972 items, 442 rows, 0 differences, portable copy verified).
- Preflight: ledger had 0063 and 0075, no 0079; `recurring_seder_suggestions` absent; exception constraints `recurring_seder_exceptions_check`, `_kind_check`; 0 series, 0 exceptions.
- After: suggestions table with row security and one policy, `authenticated` select only, `anon` nothing; exception constraints now `_kind_check` and `_moved_time`; `anon` cannot run any of the seven functions; members run the five `recurring_seder_` functions and not `seder_lock` / `seder_active`; all seven function md5 values equal the approved values; 0 series, 0 exceptions; one ledger row.
- Rollback `docs/operations/rollbacks/0079-rollback.sql` was not used.

## 0076_learning_program_choices (applied 2026-12-22, owner-approved)
- Source: PR #186 branch, file last changed in `f6cd8ea`; SHA-256 `fb0201a43bc94f822ce867e7c63805ac48201b7ec79bc750ee5b1e42d1a8cc56` matched; applied unchanged. Same backup as 0079.
- Before: `learning_programs` absent; `learning_settings` 0 rows; the old `learning_export()` and `learning_delete_all()` were saved as a rollback copy (md5 571262996f39ad317c46bb0ec59c5a41 and 184debe71186110776535b16112a0ded).
- After: `learning_programs` has row security, two policies (select, delete, own row), `authenticated` select and delete only, `anon` nothing; `learning_programs_save(text[], boolean)` runs for `authenticated` only (an `anon` call is refused, 42501); `learning_export()` includes `programs`; `learning_delete_all()` returns a `programs` count; 0 rows in `learning_programs`, `learning_settings` still 0; ledger `20261222185558 0076_learning_program_choices`.
- Advisors: nothing new for the table (the expected "signed-in users can run a SECURITY DEFINER function" notice also applies to the other member functions).
