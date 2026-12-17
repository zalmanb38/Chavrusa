# Durable notification claims: design (2026-12-17, proposal only)

Nothing here is applied. Order of work when approved: (1) owner's local Claude Code applies `0054_notification_claims.sql` (re-check the number on main first); (2) merge the app change (already in PR #163); (3) optionally `0055_report_rate_limit.sql` after the owner decides the daily cap.

**Why:** the first fix (10-minute window plus an in-process memo) cannot stop duplicates across several serverless workers, and a lost worker left no trace.

**Design:** table `notification_claims(key primary key, kind, status, attempts, claimed_at, finished_at, detail)`; functions `claim_notification` (atomic: unique-key insert, so one concurrent winner) and `finish_notification`, service role only, no member access. Key = `<type>:<row id>:<row updated_at>` so a legitimately new state (a counter-proposal) is a new notification; reports use `report_alert:<id>`.

**Rules:** freshness is judged on the database clock from the row's own timestamp; a future timestamp (negative age) or an old one is `stale`. Statuses: claimed, sent, skipped, failed, unknown; `released` deletes the claim when a send provably did not happen. Interrupted claims: member-facing kinds are never retried (marked `unknown`; a duplicate text costs money and annoys); admin alerts get one re-take (`retryInterrupted`, max 2 attempts). A database error sends nothing and answers 503.

**Rollout safety:** if the functions are not installed the app logs and falls back to the previous in-process guard, so merging before applying never silences notifications; applying first is still the intended order.

**Tests:** `scripts/test-notification-claims.mjs` (wrapper, simulated concurrent workers, interrupted sends, fallback); `RUN_PG_TESTS=1 node --test scripts/test-notification-claims-sql.mjs` (real Postgres: 20 concurrent claimers one winner, interrupted claims, re-take race, future/stale events, role access, and the report cap under concurrent and RLS conditions, including a deterministic lock test shown to fail when the lock is removed).

**Report limit (0055, separate decision):** SECURITY DEFINER trigger (members cannot read their own reports under RLS), per-reporter advisory lock (serialises concurrent submissions), also re-checks the existing one-report-per-person-per-day rule that has the same race. The cap value (10/day) is the owner's policy decision.

**Password reset:** PR #167 owns `reset-password/page.tsx`; this PR no longer touches it (commit "Leave reset-password to PR #167"). After #167 merges, adopting `passwordProblem()` there is a 3-line follow-up.
