# Account privacy and retention: handoff (2026-12-17 / 18)

Owner of this workstream: Claude (the Chavrusa PR #133 session). Branch `claude/account-privacy-2`. The Assignment and Delivery Register is not in this repository, so the entries Zalman asked for are at the bottom, ready to paste.

## Backup and recovery
- Verified backup, restored into a throwaway database and compared (0 differences): `C:\Users\zalma\ChavrusaBackups\2026-12-17_221612` (taken after 0065 and the Learning Center activation, before 0066-0068). Portable passphrase-locked copy `chavrusa-portable.tar.aes` in the same folder; `HOW-TO-RESTORE.txt` has the steps. Passphrase is held only by Zalman. Earlier backup `2026-12-17_170058` (ledger 0062) kept.
- Not in any backup: Storage photo files, Vault secrets, project settings, role passwords. Free plan: no point-in-time recovery.
- Method and script: `docs/operations/backup-and-restore.md`, `chavrusa-backup.ps1`.

## Applied to production (all additive; nothing deleted)
| Migration | What | Verified |
|---|---|---|
| 0066 | `session_history`: when a member is deleted, the remaining member keeps an anonymous date/time line per confirmed past session or recurring series | RLS own-read; anon none; synthetic probe |
| 0067 | Reports survive a member leaving (ids null, name label, `retention_hold`); contact messages get `handled_at`, `former_member`, `retention_hold`, name/email blanked when handled; `purge_expired_safety_records(dry_run default true)` service-role only | synthetic probe incl. holds and 90-day cut-offs |
| 0068 | Simultaneous deletion of both members no longer blocks (history copy skipped for members already gone); `report_evidence` keeps the text of a reported conversation (role label, time, no member id, newest 200) when the thread or either member is deleted, admin-read only, deleted with its report; purge now also counts evidence, refuses a batch over 100 reports / 500 contact messages, and logs every run in `retention_purge_log` | `scripts/fixtures/retention-probe-2.sql` on a restore of the backup; production checks after apply |

Test evidence: restored the 22:15 backup into a disposable no-network database, applied 0066-0068, ran `retention-probe.sql` and `retention-probe-2.sql` (leave, simultaneous delete, evidence on leave and on unmatch, admin-only read, hold survives, evidence purged with report, over-limit guard raises and deletes nothing, log rows, anon/authenticated cannot run the purge). `node --test scripts/test-account-privacy.mjs`: 28 pass.

Production now: 11 profiles, 5 requests, 0 messages, 0 reports, 3 contact messages (2 handled, stamped at migration time so their 90 days run from 2026-12-17). Purge dry run: 0 / 0 / 0.

## Code on this branch
- `src/app/api/cron/retention-purge/route.ts`: **inactive**. Not in `vercel.json`. Needs `CRON_SECRET`. Even then it only counts (dry run) unless `RETENTION_PURGE_ENABLED=true` AND `?confirm=delete`. Database error: 500, admin email alert, nothing retried, nothing changed (single transaction).
- Not built, waiting on wording approval (AGENTS.md): session history screen and the admin evidence view. Proposed wording (4 locales) and the Privacy Policy section 5 rewrite: `docs/wording-proposals/session-history-and-privacy-retention.md`.

## Self-delete safety checks (flag `ACCOUNT_SELF_DELETE_ENABLED` stays off)
Checked against the production schema 2026-12-17:
- [x] No foreign key to `profiles` or `auth.users` blocks a deletion (none is NO ACTION or RESTRICT).
- [x] Other member keeps a date/time record (0066); leaving both at once works (0068).
- [x] A reporter's report survives (0067); a reported conversation is kept as evidence (0068).
- [x] Contact messages minimised; photo files queued for cleanup before deletion (existing `photo_cleanup_queue`).
- [x] Route refuses admin, suspended, and a member with an open report against them (support handles it: ongoing investigation).
- [ ] Decision: `admin_actions.target_label` keeps the name of a removed account (audit trail). Keep and disclose, or blank on deletion.
- [ ] Privacy Policy section 5 and the delete wording approved (proposal above).
- [ ] Session history screen in place (so the promise to the other member is visible).
- [ ] Purge not scheduled (see below) so nothing yet enforces the 90 days; records simply accumulate until it is.
- [ ] One end-to-end run of delete on a synthetic account in a non-production database through the real route.
Activation requirement: all boxes ticked and Zalman's explicit go-ahead.

## Retention purge: activation requirements
1. Zalman approves the policy wording (section 5).
2. A dry run in production reviewed by a person (`GET /api/cron/retention-purge` with the cron secret; reports counts only).
3. Add `/api/cron/retention-purge?confirm=delete` to the `vercel.json` crons and set `RETENTION_PURGE_ENABLED=true` in Vercel. Only with Zalman's go-ahead. Removing either one returns it to dry-run only.
4. Legal holds: set `retention_hold = true` with the service role on a `reports` or `contact_messages` row; evidence is protected with its report. No screen for this yet.

## Weekly digest: controlled test (owner of the digest code to confirm; no active session found owning it)
State (updated 2026-12-18): the route now fails closed. `NEW_MEMBER_DIGEST_ENABLED=true` alone sends nothing: it also needs `NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST` (controlled test: only those addresses can receive) or `NEW_MEMBER_DIGEST_UNRESTRICTED=true` (everyone eligible; ignored while an allow-list is set). Neither set: `skipped: no_recipient_allowlist`, no edition opened. Owner-only test on a day the calendar defers: also set `NEW_MEMBER_DIGEST_TEST_IGNORE_CALENDAR=true` (works only with an allow-list; ignored otherwise). Earlier note: `NEW_MEMBER_DIGEST_ENABLED` off; `vercel.json` already calls `/api/cron/new-member-digest` daily and the route returns `skipped: disabled`. GitHub "Digest integration" runs pass on PR branches; no test sends a real email. See `docs/weekly-digest-handoff.md`.
Proposed controlled test (needs the digest owner's agreement, nothing done): (1) the owner of the digest code adds a recipient allow-list so a real send can only reach Zalman's own address; (2) run once by hand against production data with the flag on and the allow-list set; (3) confirm one email, one claim row, no second send on re-run; (4) remove the flag. No member is emailed at any step.

## AI Chavrusa
Off. Needs provider, spending limit and key from Zalman; Haiku 5.5 with a $20 monthly cap was the plan. he/fr/es wording and crisis numbers need a human reader.

## Register entries (paste into the Assignment and Delivery Register)
| Item | Owner | Status |
|---|---|---|
| Verified backup + portable encrypted copy | Claude (PR #133 session) | Delivered 2026-12-17; restore steps in the backup folder |
| Migrations 0066, 0067 | Claude | Applied and verified 2026-12-17 |
| Migration 0068 (evidence, simultaneous delete, purge hardening) | Claude | Applied and verified 2026-12-18; on main |
| Retention purge route | Claude | On main, inactive; awaiting approval to schedule |
| Session history screen | Claude | Blocked on wording approval |
| Privacy Policy section 5 rewrite | Claude | Wording proposed; awaiting Zalman |
| Self-delete | Claude | Off; checklist above |
| Weekly digest controlled test | Digest/notifications owner (unconfirmed) | Plan proposed; needs owner |
| AI Chavrusa live calls | Zalman (key, limit) | Off |
