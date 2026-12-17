# Durable notification claims: design v2 (2026-12-17, proposal only)

Nothing here is applied. Migration numbers (0054 claims, 0055 report limit) are provisional: re-check main and open PRs when scheduling. Sequence (approved in principle): (1) consolidated SQL review; (2) owner's local Claude Code applies 0054 (and, separately, 0055); (3) merge the app change. **The app now fails closed**: until 0054 is applied, notification and report-alert routes send nothing and answer 503, so migration-first is required, not just preferred.

## What changed after Codex's addendum
1. **Attempt tokens.** Each claim returns a random token; `finish_notification(key, token, ...)` only works for the current token, and every re-take issues a new one. An old, stalled worker can neither finish nor release a newer claim.
2. **Confirmed non-dispatch vs ambiguous.** `sendEmail`/`sendSms` now say why a send failed: `refused` (4xx, final), `deferred` (no key yet, 429: safe to retry), `ambiguous` (timeout, network error, 5xx: may have been delivered). Recorded as `failed` / `released` / `unknown`; worst case wins. Ambiguous is never resent.
3. **Human-review queue.** View `notification_review_queue` (ambiguous, interrupted, exhausted claims, and claims open past 2 minutes); `admin_notification_review_queue()` and `admin_resolve_notification()` for signed-in admins (`is_admin()`); the daily admin digest adds a line when the queue is not empty (skipped silently until the view exists).
4. **Fail closed.** The in-process fallback and `notify-guard.ts` are removed. Database error, thrown error or missing functions all mean `unavailable`: nothing is sent, 503.
5. **Bounded retries.** `attempts` counts every take, interrupted or released, against `p_max_attempts` (3). Released claims are no longer deleted (which reset the count); exhausted claims become `exhausted` and join the queue.
6. **Report timestamps are database-owned** (0055): a trigger overwrites `created_at`, so a member cannot back-date a report to dodge the 24h counts or the alert freshness check, nor future-date one.

## Rules kept
Freshness judged on the database clock from the row's own timestamp (future = stale). Member kinds: interrupted claim becomes `unknown`, never retried. Admin kinds: may re-take a stalled claim while attempts remain. Key = `<type>:<row id>:<row updated_at>`; reports use `report_alert:<id>`.

## Report limit (0055, kept separate from 0054)
Owner-approved 2026-12-17: 10 reports per member per rolling 24 hours, keeping the one-report-per-person-per-day rule and human moderation. SECURITY DEFINER trigger, per-reporter advisory lock (serialises concurrent submissions; also fixes the same race in the existing per-target check), database-owned `created_at`. Observation, not changed: other columns on a member's report insert (for example `status`) are also client-supplied; worth a separate look.

## Tests
- `scripts/test-notification-claims.mjs`: wrapper vs an in-memory model (concurrent workers, tokens, bounded retries, fail closed, outcome mapping) and email failure classification. 9 pass.
- `RUN_PG_TESTS=1 node --test scripts/test-notification-claims-sql.mjs`: real throwaway Postgres, 16 pass: 20 concurrent claimers one winner; token ownership; interrupted and ambiguous never resent; retries bounded; review queue and admin-only access; service-role-only functions; report cap under concurrency and RLS; deterministic lock race; back-dated reports. Mutation-checked: removing the token check, the timestamp override, the lock or the attempts bound each makes tests fail.

## Coordination
- **PR #166 (scheduling):** its stale-action guard keys on `study_sessions.updated_at`, the same version stamp used in the claim key, so a countered proposal is a new claim and a stale tap is not. It does not touch the notify routes; nothing here edits its files. Scheduling notifications that fail ambiguously land in this review queue rather than being resent; if #166 wants automatic retry for scheduling notices, it must treat `released` only.
- **PR #167:** reset-password untouched here.
- **Codex cron/health work:** this PR adds one optional line to `api/cron/admin-digest`; flagged in case that file is being changed elsewhere.
