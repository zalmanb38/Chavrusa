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
