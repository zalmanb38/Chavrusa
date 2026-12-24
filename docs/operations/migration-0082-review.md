# Migration 0082 (session reminders dry-run foundation): review and execution package

**Status:** file in repo, NOT applied anywhere. Applying needs Zalman's separate approval. Scheduled dry runs and any delivery are separate, later approvals.

## Where things live (single source of truth)
- Migration: `supabase/migrations/0082_session_reminders_dry_run.sql`, in PR #242 (base `release-next`). SHA-256 `a94fd6717602b8556f34cb016173b21d128a7b42cc6bebba3322d05305acd1de` (LF).
- Rollback: `docs/operations/rollbacks/0082-rollback.sql` (same PR).
- Paste prompt for Local: `/mnt/project-files/member-journey-review/proposed/apply-prompt-0082.txt`. It must name the commit on `main` that contains the file after the release merge.
- Numbering: 0081 = PR #217, 0083 applied (PR #235), 0084/0085 on other branches, 0086 reserved. 0082 stays reserved for this file; re-check main, open PRs and the production ledger before applying.

## What it does
Adds `notification_preferences.session_reminders boolean not null default false`, `notification_preferences.reminder_time_zone text` (1-64 chars or null), and private table `session_reminder_log` (key primary key, user_id fk profiles on delete cascade, occurrence_at, lead 24h/1h, mode dry_run/sent, channels, skip_reason, decided_at). RLS on, no policies, grants to service_role only. No functions, triggers, cron or delivery.

## Reviewer checklist (independent review requested from Codex; Cloud wrote it, so Cloud must not self-approve)
1. Privacy: log holds user id + times only; no names, emails, phone, message text. Route returns totals only.
2. Permissions: members cannot read or write the log (no grant, no policy). The new columns on `notification_preferences` fall under the existing own-row policies: confirm a member can set their own switch and cannot set anyone else's, and that no policy or column grant lets a member write `mode='sent'` rows.
3. Idempotency: `add column if not exists`, `create table/index if not exists`; second run is a no-op (verified on Postgres 16).
4. Rollback: drops only what 0082 added (verified).
5. Account deletion: `session_reminder_log.user_id` cascades from profiles, so deleting the login removes the rows. The export (if it lists preferences) does not yet include the switch or zone: decide whether to add (no wording change).
6. Defaults: switch off for every existing member; nothing changes behaviour until the switch is on and `SESSION_REMINDERS_DRY_RUN=true`.

## Execution package (when approved)
Staging (`chavrusa-preview`) first, post-checks, then production after a verified backup. Exact steps and read-only checks are in the paste prompt. Nothing here enables a flag.

## Independent review result (23 Dec 2026) and what was done
Review: `/mnt/project-files/migration-review-artifacts/review-0082-0084-0085.md`. Verdict: 0082 safe to apply as is (checksum unchanged).
Fixed in code (no SQL change): M4 dedupe key now includes the start minute, so a rescheduled session or seder gets a new reminder; M5 dry run skips suspended, deactivated and blocked pairs and counts them as `pair_inactive`; M6 dry-run rows are keyed `dry:...`, separate from real sends (`sent:...` will be used by the sender, which must never read `dry:` rows); L1 planning is per-member try/catch and a junk zone is counted as `bad_zone`; L3 the result has a `truncated` flag.
Deferred, needs a migration change and is NOT in 0082 (checksum kept): L2 `session_reminders_at` consent timestamp, and L1 DB-side zone validation. Add them in a later migration before SMS reminders exist. L3 purge of old log rows: add to the retention route before the log can grow (delivery stage).
