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
| 0069 | The ordinary administrator action log no longer keeps the name of a deleted member: new `account_deleted` entries and entries about a member who is gone are stored with an empty label; a member's earlier entries are blanked when they are deleted; the 2 existing labels of deleted members were blanked at apply time. Event, time, acting admin and detail are kept. Safety evidence is separate (reports, `report_evidence`). | `retention-probe-3.sql`; production: 4 entries kept, 0 labels on deleted members |

Test evidence: restored the 22:15 backup into a disposable no-network database, applied 0066-0068, ran `retention-probe.sql` and `retention-probe-2.sql` (leave, simultaneous delete, evidence on leave and on unmatch, admin-only read, hold survives, evidence purged with report, over-limit guard raises and deletes nothing, log rows, anon/authenticated cannot run the purge). `node --test scripts/test-account-privacy.mjs`: 28 pass.

Production now: 11 profiles, 5 requests, 0 messages, 0 reports, 3 contact messages (2 handled, stamped at migration time so their 90 days run from 2026-12-17). Purge dry run: 0 / 0 / 0.

## Code on this branch
- `src/app/api/cron/retention-purge/route.ts`: **inactive**. Not in `vercel.json`. Needs `CRON_SECRET`. Even then it only counts (dry run) unless `RETENTION_PURGE_ENABLED=true` AND `?confirm=delete`. Database error: 500, admin email alert, nothing retried, nothing changed (single transaction).
- Admin evidence view (released 2026-12-18): Admin Reports page shows the kept conversation text under "Preserved conversation evidence" (he: תיעוד שיחות שנשמר כראיה; fr: Éléments de preuve conservés issus des conversations; es: Evidencia conservada de conversaciones) and the saved name label when a member has left. Not browser-tested against real admin data: no synthetic admin session in CI yet.
- Session history screen (released 2026-12-18): `/[locale]/(member)/profile/history`, linked from My Profile only once a preserved entry exists. Title, explanation and empty state approved in four languages; the English, Hebrew, French and Spanish empty states say "someone you studied with" instead of "study partner" because the site's wording test retires that phrase. Browser-tested in CI (empty state, preserved row with no name or note, signed-out redirect, profile link).
- Privacy Policy section 5 (released 2026-12-18, last-updated date changed to December 18, 2026 in all four languages): deletion "at that time or within 30 days, subject to the retention exceptions"; study history described as free of direct personal identifiers with no guarantee against inference; 90-day policy with the disclosure that scheduled deletion is not yet running; 200-message evidence limit, admin-only, deleted with the report, messages may identify people; exceptions; backups "may remain temporarily ... until those backups expire or are deleted" (no unconditional 90-day promise).

## Self-delete safety checks (flag `ACCOUNT_SELF_DELETE_ENABLED` stays off in production)
- [x] No foreign key to `profiles` or `auth.users` blocks a deletion (none is NO ACTION or RESTRICT).
- [x] Other member keeps a date/time record (0066); leaving both at once works (0068).
- [x] A reporter's report survives (0067); a reported conversation is kept as evidence (0068).
- [x] Contact messages minimised; photo files queued for cleanup before deletion (existing `photo_cleanup_queue`).
- [x] Route refuses admin, suspended, and a member with an open report against them (support handles it: ongoing investigation).
- [x] Admin action log keeps no deleted member's name (0069, decided 2026-12-18).
- [x] End-to-end run through the real route in a non-production environment: workflow "Account deletion integration" (`.github/workflows/account-delete-integration.yml`, `scripts/check-account-delete-local-stack.mjs`), a local Supabase stack built from the committed migrations, synthetic accounts, self-delete switched on only inside that job. 7 scenarios passed (run 50222741989 on `claude/admin-evidence-ui`): signed-out and wrong-email refusals, admin/suspended refusal, open-report 409 that keeps the conversation, member leaves (login and profile gone, partner keeps one anonymous history row with no name or note), reporter leaves (report survives with a name label, 2 evidence rows with roles only), contact message blanked, two members deleted at once.
- [x] Full verification on this work: `npm test` 550 pass, 0 fail, 69 skipped; `npm run verify` (typecheck, lint, RSC check, production build) passes.
- [x] Privacy Policy section 5 approved and released in four languages (2026-12-18).
- [x] Session history screen built, approved and released; browser-tested.
- [ ] Backup retention policy made operational: policy, inventory, procedure and log are in `backup-and-restore.md`; nothing deleted (Zalman: no deletions on 2026-12-17/18); portable copies must be logged; a ledger of deleted account ids (no personal data) is still needed so a restore cannot revive a self-deleted member.
- [ ] Purge not scheduled (below), so nothing yet enforces the 90 days; the policy wording says so.
- [x] Photo file removal tested against local Storage (synthetic object removed, queue empty) and the confirmation dialog tested in a real browser (disabled until the exact email, Cancel deletes nothing, confirm deletes and leaves the page): workflow "Account deletion integration", all scenarios and browser checks pass (run 50228877562).
- [x] (Resolved 2026-12-18) Delete-dialog wording conflict: replaced with the owner-approved wording in four languages (title, three explanation paragraphs with a Privacy Policy link, confirmation prompt, Cancel / Permanently delete my account). Old note: **Delete-dialog wording conflicts with the released policy.** `DeleteAccount.removed2` says the people you were connected with "will no longer see" your sessions, and `DeleteAccount.kept` mentions only safety-report records. Section 5 now discloses preserved study dates and backups. Needs revised wording (four languages) approved before activation. Not changed: copy rule.
Activation requirement: all boxes ticked, a second full verification right before, and Zalman's explicit go-ahead.

## Retention purge: activation requirements
1. Zalman approves the policy wording (section 5).
2. A dry run in production reviewed by a person (`GET /api/cron/retention-purge` with the cron secret; reports counts only).
3. Add `/api/cron/retention-purge?confirm=delete` to the `vercel.json` crons and set `RETENTION_PURGE_ENABLED=true` in Vercel. Only with Zalman's go-ahead. Removing either one returns it to dry-run only.
4. Legal holds: set `retention_hold = true` with the service role on a `reports` or `contact_messages` row; evidence is protected with its report. No screen for this yet.

## Weekly digest: controlled test
State (updated 2026-12-18): the route now fails closed. `NEW_MEMBER_DIGEST_ENABLED=true` alone sends nothing: it also needs `NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST` (controlled test: only those addresses can receive) or `NEW_MEMBER_DIGEST_UNRESTRICTED=true` (everyone eligible; ignored while an allow-list is set). Neither set: `skipped: no_recipient_allowlist`, no edition opened. Owner-only test on a day the calendar defers: also set `NEW_MEMBER_DIGEST_TEST_IGNORE_CALENDAR=true` (works only with an allow-list; ignored otherwise). Earlier note: `NEW_MEMBER_DIGEST_ENABLED` off; `vercel.json` already calls `/api/cron/new-member-digest` daily and the route returns `skipped: disabled`. GitHub "Digest integration" runs pass on PR branches; no test sends a real email. See `docs/weekly-digest-handoff.md`.
Owner: Claude Code Cloud (assigned by Zalman 2026-12-18). The recipient allow-list and the fail-closed switch (my step 1) are in #176. Remaining steps for the owner: run once by hand against production data with the flag on, the allow-list set to Zalman's own address and, on a deferred day, the calendar override; confirm one email, one claim row, no second send on re-run; then remove the flags. No member is emailed at any step. I did not run it.

## AI Chavrusa
Off. Needs provider, spending limit and key from Zalman; Haiku 5.5 with a $20 monthly cap was the plan. he/fr/es wording and crisis numbers need a human reader.

## Register entries (paste into the Assignment and Delivery Register)
| Item | Owner | Status |
|---|---|---|
| Verified backup + portable encrypted copy | Claude (PR #133 session) | Delivered 2026-12-17; restore steps in the backup folder |
| Migrations 0066, 0067 | Claude | Applied and verified 2026-12-17 |
| Migration 0068 (evidence, simultaneous delete, purge hardening) | Claude | Applied and verified 2026-12-18; on main |
| Migration 0069 (no deleted names in admin log) | Claude | Applied and verified 2026-12-18; on main |
| Retention purge route | Claude | On main, inactive; awaiting approval to schedule |
| Admin conversation-evidence view | Claude | Released 2026-12-18 (headings approved in four languages) |
| Session history screen | Claude | Released 2026-12-18; browser-tested |
| Privacy Policy section 5 rewrite | Claude | Released 2026-12-18 in four languages |
| Account deletion end-to-end check (CI, local stack, real browser, local Storage) | Claude | Delivered; all scenarios and browser checks pass |
| Self-delete activation | Claude | Off; open: delete-dialog wording, deleted-id ledger, backup retention operational, Zalman's final approval |
| Weekly digest controlled send | Claude Code Cloud | Assigned by Zalman 2026-12-18; allow-list in #176; send not yet run |
| AI Chavrusa live calls | Zalman (key, limit) | Off |

| Backup retention policy | Zalman (execution), Claude (documentation) | Documented in `backup-and-restore.md`; not operational; no backups deleted |

## Profile visibility and age-range privacy (migrations 0070-0072, released together, order matters)
Why: the Privacy Policy says a profile is visible while the member is looking; the database allowed any signed-in member to read not-looking members and the raw `age_range` of members who hid it.
- **0070** (database only): profiles read policy = yourself, admins, or (active, not suspended, has not blocked you, and looking OR you have a pending/accepted/admin-resolved request with them OR you blocked them, so the Blocked list still works). Declined requests do not keep a profile visible. Blocking: blocker -> blocked is readable (to unblock), blocked -> blocker is not; requests and messages are refused across a block either way (`blocked_either_way`, probed).
- **0071** (PARTIAL by itself): adds view `profile_age_ranges` (real value for self, admins, accepted chavrusas and unhidden; blank for strangers who hid it). It does NOT protect the raw column; age-range privacy is complete only when the app release reading the view is live AND 0072 is applied.
- **App release** (this PR): every read of another member's age range goes through `src/lib/age-ranges.ts` (Browse, Browse age filter, Requests, match page, own profile, suggestions); the admin member page reads the raw value with the service role.
- **0072**: revokes SELECT on `profiles.age_range` from members/anon and redefines `save_profile` (same text as 0046, but without `EXCLUDED.age_range`, which needs SELECT on the column; found by the probe, it would have broken every profile save). Apply ONLY after the app release is deployed.
- Audit result: security-definer functions callable by members return no member rows except admin-gated ones (return nothing for non-admins, probed) and `browse_preview_cards` (looking members only, no ids or names); digests and `weekly_digest_browse` are service-role only and return counts or run for the recipient; Browse, Map and Suggested all filter `is_looking` in the query.
- Probes (throwaway Postgres from the full chain): `scripts/fixtures/profile-visibility-probe.sql`, `scripts/fixtures/age-range-revoke-probe.sql`; node guards `scripts/test-profile-visibility.mjs`, `scripts/test-age-ranges.mjs`.
- Production steps: merge PR #181 and let it deploy (nothing is applied by merging), Local confirms a fresh verified backup, apply 0070 and 0071, verify, apply 0072, verify. Prompt: `/mnt/project-files/account-privacy-01/visibility/paste-prompt.md`.
- Age-range options mismatch (live constraint rejected beis_medrash, kollel, 18-20, 21-23, 24-26): corrected by migration 0074 (PR #182, constraint widened to the union of old and new values, no data or privacy objects touched; independent of 0072). Zalman gave advance approval (2026-12-18): Local applies it right after 0070-0072 are applied and verified, under the same fresh backup; merged as PR #182. Rehearsed on a throwaway Postgres (all options save with 0072 in place, privacy probes pass). Not applied until Local runs it; prompt `/mnt/project-files/account-privacy-01/visibility/paste-prompt-0074-age-range-options.md`.

## Cross-references (the Master Roadmap and the Completion Register are not in this repository)
Entries to add there, all referring to this file:
- Master Roadmap, "Member data rights": account privacy and retention (migrations 0066-0069, session history screen, admin evidence view, Privacy Policy section 5, deletion test in CI) is DELIVERED; "Self-delete activation" and "Automated retention purge activation" remain BLOCKED on the open items above and on Zalman's final approval.
- Completion Register: 2026-12-18 completed items: 0066, 0067, 0068, 0069, retention purge route (inactive), session history screen, admin evidence view, privacy wording (four languages), account deletion end-to-end and browser checks, backup retention policy (documented).
- Completion Register (pending, after Zalman applies): 0070 profile visibility by context, 0071 age-range view (partial), 0072 raw age-range revoke + save_profile fix, age-range app release, post-application verification.
- Living Project Handoff: link to `docs/operations/account-privacy-handoff.md` and `docs/operations/backup-and-restore.md`.

## Update 2026-12-18 (late): deleted-account ledger, dialog wording, backup procedure
- **Migration 0073** (originally numbered 0070; renumbered because another session's profile-visibility migrations took 0070-0072. Applied to production 2026-12-18 under the name deleted_account_ledger_bucket; additive): private Storage bucket `deleted-account-ledger`, no policies for members or the public. Verified after applying: private, 2 KB JSON-only limit, no storage policy names it, no unfiltered policy exists.
- **Ledger**: every deletion (member's own or administrator's) writes `<id>.json` {v, id, started_at, completed_at} BEFORE deleting the login; failure to write it refuses the deletion (`ledger_unavailable`). Lives in Storage so a database restore cannot roll it back. Code: `src/lib/deletion-ledger.ts`, wired into `deleteMemberAccount`.
- **Restore reconciliation**: `scripts/reconcile-deleted-accounts.mjs` (read-only by default; `--apply`, `--complete-interrupted`, `--max`, `--export`). Procedure and limits: `docs/operations/restore-reconciliation.md`. Tested in CI on a disposable local stack (restored account removed, newer account kept, interrupted needs flag, limit refuses, ledger closed to members/public) and in unit tests.
- **Delete dialog**: approved wording in en/he/fr/es; the old "What is removed / What we may keep" lists are gone. Self-delete is STILL OFF in production.
- **Backup retention**: procedure, owner duties and report script (`scripts/ops/backup-retention-report.ps1`, read-only) in `backup-and-restore.md`. No backups deleted. The Privacy Policy keeps the conditional backup sentence; a universal 90-day promise waits for one full monthly cycle, a complete copy log and a clean provider-backup check.
- **Self-delete activation requirements still open**: (1) Zalman's final activation approval; (2) one monthly backup-retention cycle run and the copy log completed (owner); (3) a fresh verified backup including a ledger export (owner runs the backup script; I cannot, it needs the database password); (4) Zalman's sign-off that a deletion tested end to end in production-like conditions is enough. Automated purge activation requirements are unchanged (above).

## Update 2026-12-18 (night): profile-visibility release preparation (0070-0072)
- Production ledger checked (list_migrations): ends 0069 then `deleted_account_ledger_bucket` (repo file 0073, a Storage bucket only). 0070-0072 touch the profiles policy, a new view and a column grant; none depends on or conflicts with 0073, so applying them after it is safe. Do not renumber or re-apply 0073.
- Production read-only check before applying: the profiles policy is still the pre-0070 form, `private.has_blocked_me` exists, `has_connection_with`, `i_blocked` and the view do not exist yet, `age_range` is still selectable by members, `save_profile` still reads `EXCLUDED.age_range` (the reason 0072 must redefine it). 11 profiles, 1 not looking, 4 with an age range.
- PR #181 app code is merged and deployed (Vercel success on 1510364 and ca2ac77). PR #182 (migration 0074, age-range constraint options) is open, independent of 0072, and goes AFTER 0072; not applied, not merged by me.
- Ledger rebuild: `--import` recreates missing entries from the JSON export or from a backup's `storage.objects` listing; tested in unit tests and CI. Activation requirements for self-delete and purge: `docs/operations/activation-checklist.md`.
- Backup for this release started in a terminal tab (waiting for the owner's database password and passphrase). Nothing applied yet.

## Update 2026-12-22: production migration status (for the central handoff and the release status)
All applied to production project `pjlzngbaroswqgcvynro`, each after a verified backup and with its checks recorded in `docs/operations/profile-visibility-release.md` and `docs/operations/migrations-0075-0077-records.md`:

| Migration | Applied | State |
|---|---|---|
| 0070, 0071, 0072 profile visibility and age range | 2026-12-18 | applied and verified |
| 0073 deleted-account ledger bucket (ledger name `deleted_account_ledger_bucket`) | 2026-12-18 | applied and verified |
| 0074 age-range options | 2026-12-18 | applied and verified |
| 0075 confirmed session agreement | 2026-12-22 | applied and verified |
| 0076 learning program choices | 2026-12-22 | applied and verified |
| 0077 notification events | 2026-12-22 | applied and verified (kept by the owner) |
| 0078 | not applied | not part of this release |
| 0079 weekly seder agreement | 2026-12-22 | applied and verified |

The database side of the matching features is therefore in place: confirmed-session agreement (0075, PR #191 merged), Today's Learning program choices (0076, PR #186), notification events (0077, PR #199 merged, inert until nothing calls the purge and no cron is scheduled), weekly seder agreement (0079). Releasing each user-facing feature is a code and flag decision for its owner session; no flag was changed by this work. Self-delete, retention purge, the weekly digest and AI calls in production remain off. A Preview-only AI demo configuration exists in Vercel (provider `demo`, no API key).

Backups: `C:\Users\zalma\ChavrusaBackups\2026-12-22_135306` is the latest verified backup. The backup script now supports a one-time `-Setup` and unattended `-Stored` runs with Windows per-user encryption; the original script is kept as `chavrusa-backup.original.ps1`.
