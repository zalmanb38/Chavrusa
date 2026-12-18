# Activation checklist: self-service account deletion and automated retention purge

Both stay OFF until Zalman gives a separate, explicit go-ahead for each. This page says exactly what must be true first. Last reconciled 2026-12-18 (against the Master Roadmap of 2026-12-17: CL-25, CL-27, CL-29, CL-30).

## A. Self-service account deletion (`ACCOUNT_SELF_DELETE_ENABLED`, off in production)
**Already done and verified (do not redo):** deletion cascade and no blocking foreign keys; the other member keeps an anonymous date record (0066); reports survive and a reported conversation is kept as evidence (0067, 0068); contact messages minimised; admin log keeps no deleted names (0069); photo files removed and queued before deletion; the route refuses admins, suspended members and members with an open report; the approved delete dialog in four languages; Privacy Policy section 5 in four languages; the deleted-account ledger in Storage with its restore reconciliation, rebuild-from-export and rehearsal (migration 0073, `restore-reconciliation.md`); CI "Account deletion integration" on every relevant change (real route, real browser dialog, photo removal, history screen, admin evidence, ledger).

**Must be done BEFORE activation (genuine blockers):**
1. A fresh verified backup taken AFTER the ledger and the privacy migrations are in production, with its ledger export beside it. (Done on the day 0070-0072 are applied; see the release report.)
2. Zalman confirms in the Supabase dashboard (Database, Backups) that no provider-managed backups or point-in-time recovery are on (free plan: none expected). If any is on, the Privacy Policy sentence about backups must be re-checked first.
3. Zalman records every place a portable backup copy is kept (the log in `backup-and-restore.md`), and sets a monthly reminder for the retention routine. Reason: the policy promises deleted data stays in backups only "temporarily, until they expire or are deleted"; that is true only if somebody expires them.
4. A second full verification run on the final head immediately before switching on (`npm run verify`, `npm test`, the CI workflow, live smoke).
5. Zalman's explicit go-ahead, then set `ACCOUNT_SELF_DELETE_ENABLED=true` in Vercel (nothing else) and redeploy; confirm the card appears on My Profile and that the route answers 401 (not 404) when signed out. Do the first real deletion with a synthetic test member, not a real one.

**Can be handled by ongoing monthly maintenance (not blockers):**
- Deleting backups older than 90 days (the first backup is eligible on 2027-03-17; none is older than 90 days today, so "temporarily" is already true).
- Taking a fresh verified backup and ledger export each month.
- A universal "90 days" statement for backups in the Privacy Policy. Stays conditional wording until one full monthly cycle has run, the copy log is complete and the provider check (item 2) is clean.
- Wiring the monthly reminder into a calendar.

**Rollback:** set `ACCOUNT_SELF_DELETE_ENABLED` back to anything but `true` and redeploy; the route returns 404 and the card disappears. A deletion that already happened is not undone (by design); a database restore is followed by the reconciliation in `restore-reconciliation.md`.

## B. Automated retention purge (`RETENTION_PURGE_ENABLED`, off; route not in `vercel.json` crons)
Required before activation:
1. Self-delete is active or scheduled (the purge mostly acts on records left by deleted members), OR Zalman wants the safety-report/contact-message 90-day rule enforced earlier; his decision.
2. A production DRY RUN reviewed by a person: `GET /api/cron/retention-purge` with `Authorization: Bearer <CRON_SECRET>` (counts only, deletes nothing). Expect 0/0/0 today.
3. Legal-hold method agreed (`retention_hold = true` set with the service role; no screen for it yet) and any open investigation marked.
4. Zalman approves adding `/api/cron/retention-purge?confirm=delete` to `vercel.json` crons AND setting `RETENTION_PURGE_ENABLED=true`. Removing either returns it to dry-run only. The run refuses more than 100 reports or 500 contact messages at once (`purge_over_limit`) and logs every run in `retention_purge_log`.
5. Privacy Policy sentence "until our scheduled deletion is running, some may be kept for longer" is then updated (needs approved wording in four languages).
Not a blocker: the purge does not touch backups; backup expiry is the monthly routine above.
