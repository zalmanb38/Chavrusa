-- 0075 (PROVISIONAL, central order set 2026-12-22: 0075 this fix, 0076 Learning program selection, 0077 notifications V2; re-check main, open PRs and the production ledger before use).

Status: PR only. Not applied anywhere. Applying needs Zalman's separate approval and goes through the usual paste prompt for his local Claude Code.
Numbering (2026-12-22, central order from Zalman): main ends at 0074; this fix is 0075, Learning program selection 0076, notifications V2 0077. Re-check main, open PRs and the production ledger before use.

## The defect
`guard_study_session_update` (0025) guarded changes INTO confirmed, not changes to an already-confirmed row. The member who did not propose the time could change `scheduled_at` through the API; the row stayed confirmed and nobody was asked.

## The rule after 0076 (signed-in callers; service role / SQL editor unchanged)
- A confirmed row is frozen: time, proposer and match cannot change; it cannot go back to proposed.
- The only change allowed is explicit cancellation (status to cancelled), by either participant.
- Changing a confirmed time = a new proposal with `replaces_session_id`. The original stays confirmed while it is open. Declining (cancelling) the proposal leaves the original. Confirming it cancels the original in the same statement. Cancelling the original cancels an open change to it. One open change per original (partial unique index).
- Direct API/SQL paths are covered because the rules live in triggers, not UI.

## Evidence (throwaway Postgres 16, chain 0001-0074 + 0075, real roles)
`scripts/pg-chain/db-probe-confirmed-session.sql` prints `CONFIRMED-SESSION PROBE OK`. It covers: other member cannot move or reopen; proposer cannot move or reassign; stranger gets zero rows and cannot attach a replacement; replacement must point at a confirmed session of the same match; decline keeps the original; confirm cancels the original; cancel cascades; revived cancelled refused; existing propose, counter, confirm on a proposed row still works; note edit allowed. Negative control: with the old 0025 guard, the same move succeeds (status stays confirmed, time moved). Re-applying 0076 is clean (idempotent).
Concurrency: replacement uniqueness is enforced by an index; the cascade runs in the same transaction as the status change; double confirms are no-ops because the update targets `status = 'confirmed'` rows only.
Compatibility: no existing row is changed; the new column is null everywhere; app code needs no change today (the site has no control to change a confirmed time). A UI to propose a change (sets `replaces_session_id`) is a follow-up.

## Rollback
See the end of `supabase/migrations/0075_confirmed_session_guard.sql` (drops the new triggers, functions, index and column, then re-creates the 0025 guard). No data is lost.

## How to rerun
Create a throwaway cluster as in `scripts/pg-chain/run.sh`, apply `supabase/migrations/*.sql` up to 0074, then 0075, then the probe. Never run against a real database.
