# Migration 0077 — notification events (approval package)

Status: **not applied**. Needs Zalman's explicit approval, and only after 0075 (PR #191) is applied and verified.

## What it adds
One table, `notification_events`, written by AFTER triggers when something genuinely changes, read only by the member it is for:
a request accepted, a session confirmed, rescheduled (both agreed) or cancelled, and a recurring seder created, changed, paused, resumed, ended, or one week skipped, moved or restored. A **declined request writes nothing**.

Safeguards: no direct insert/update/delete for members; the only RPCs are `mark_notification_events_read(ids)` (own rows, at most 200 ids, only ids that were displayed) and `purge_notification_events()` (service role only). A repeated change gets a new id, so "Mark all as read" cannot hide an unseen change. Event writing never blocks the action that caused it (errors become warnings). Events go with the connection if it is unmatched or blocked. The acting member is never stored. Existing email/text preferences are untouched; nothing here sends anything.

## Order and numbering
Main ends at 0074. 0075 = PR #191, 0076 = PR #186 (Learning program choices), 0077 = this. Checked against open PRs on 2026-12-22.

## Evidence
`scripts/pg-chain/db-probe-notification-events.sql` prints `NOTIFICATION-EVENTS PROBE OK` on a throwaway Postgres 16 with 0001-0074, then #191's 0075, then this file. Re-applying the file is clean. Members hold no insert/update privilege on the table and no execute on the purge. Independent review: rounds 1-3 passed on the code (see the project files). Not tested: production, load.

## Retention
The page shows 14 days. `purge_notification_events()` deletes rows older than 30 days, but **nothing calls it yet**; do not describe deletion as automatic until a pg_cron job (extension available, not installed) is approved and verified in `cron.job_run_details`.

## Rollback
See the trailer of the migration file (drop four triggers, the functions, then the table). Safe: no other object depends on the table.
