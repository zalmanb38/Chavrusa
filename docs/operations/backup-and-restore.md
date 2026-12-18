# Backup and restore procedure (Chavrusa Link)

Status: procedure only. Written 2026-12-17 from the repository; nothing here was run against production. Provider facts marked **(verify)** must be confirmed in the dashboard by the owner, because threads cannot read them.

## What holds data
| Data | Where | Covered by Supabase database backup? |
|---|---|---|
| Profiles, requests, connections, messages, reports, consent records, age confirmations, welcome/digest claims | Supabase Postgres (`public` schema) | Yes |
| Login accounts and password hashes | Supabase Auth (`auth` schema, same database) | Yes |
| Profile photos | Supabase Storage bucket `profile-photos` | **No.** Database backups hold only the file records, not the image files. Export separately. |
| Code, migrations | GitHub `zalmanb38/Chavrusa` | n/a (git is the copy) |
| Secrets (Supabase, Resend, Twilio, hook secret) | Vercel environment variables | No. Keep a private list of secret **names** and where each can be re-issued. Never store values in the repo or chat. |
| DNS and mail routing | Domain registrar, ImprovMX, Resend | No. Screenshot or export the records once. |

## Choose a tier
- **Free / already included:** Supabase daily backups exist only on paid plans **(verify the plan)**. On the free plan there is no automatic restore point, so use the manual export below weekly.
- **Paid options (owner decision):** Supabase Pro daily backups (7-day retention) and, as an add-on, point-in-time recovery. PITR is the option that matters if a bad deploy or a mistaken bulk edit has to be rolled back to a minute.

## Manual database export (free, any plan)
Run from the owner's own computer, never from a thread. Needs the Supabase connection string from Project Settings, Database (keep it private):
1. `supabase db dump --db-url "<connection string>" -f chavrusa-schema.sql`
2. `supabase db dump --db-url "<connection string>" --data-only -f chavrusa-data.sql`
3. Also dump the auth data: `supabase db dump --db-url "<connection string>" --data-only --schema auth -f chavrusa-auth.sql`
4. Store the three files in an encrypted location (not the repo, not a shared drive link). They contain member data: treat as private under the privacy policy.

## Photo export
1. In the dashboard, Storage, bucket `profile-photos`: download, or use the Supabase CLI `supabase storage cp -r ss:///profile-photos ./photos-backup --experimental`.
2. Keep alongside the database dump from the same day, since the dump's photo rows point at these paths.

## Restore drill (do once before heavy promotion, then each quarter)
Never restore over production for a drill.
1. Create a scratch Supabase project (free tier is enough).
2. Apply `supabase/migrations/*` in order, or restore `chavrusa-schema.sql`.
3. Load `chavrusa-data.sql`. Ignore errors for tables that exist only in the managed `auth`/`storage` schemas; load `chavrusa-auth.sql` into the scratch project's `auth` schema if testing logins.
4. Upload `photos-backup` into a bucket named `profile-photos`.
5. Point a local build at the scratch project (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) and check: sign in as a test member, Browse shows members, a photo loads, Admin lists users.
6. Record the date, the dump age and how long it took. Delete the scratch project and the dump copies when finished.

## If production data is damaged
1. Stop the damage first: pause the cause (revert the deploy in Vercel, or switch off the feature flag involved). Do not run repair SQL from a thread.
2. With PITR or a daily backup: restore into a **new** project from the dashboard, compare, then copy back only the affected rows with SQL the owner has read first. Avoid replacing the live project unless the damage is broad.
3. Without a backup: use the latest manual dump for the affected tables only.
4. Tell affected members only if their data was exposed or lost, in plain words, after the owner approves wording.

## Owner checklist (30 minutes, once)
- [ ] Confirm the Supabase plan and whether daily backups and PITR are on **(verify)**.
- [ ] Do one manual export plus one restore drill.
- [ ] Put a weekly reminder on the owner's calendar for the manual export if on the free plan.
- [ ] Keep the secret-names list and DNS record export somewhere private.

## Backup retention policy (adopted in principle by Zalman 2026-12-18; operational procedure below, enforcement is manual)
Why: the Privacy Policy tells members that deleted information "may remain temporarily in our secure backups until those backups expire or are deleted". The policy below is what makes "expire or are deleted" true. The Privacy Policy deliberately does NOT promise an unconditional 90-day maximum yet.

### Inventory of backups that can hold deleted information
| Kind | Where | Can the 90-day rule be applied? |
|---|---|---|
| Verified manual backup (`chavrusa-backup.ps1`) | `C:\Users\zalma\ChavrusaBackups\<timestamp>`, Windows-encrypted to Zalman's account | Yes: a person deletes the folder |
| Portable passphrase-locked copy (`chavrusa-portable.tar.aes`) | In the same folder, and any second device or cloud drive Zalman copies it to | Only for copies Zalman records. Copies he makes must be listed in the log below, or the rule cannot be promised |
| Off-site copy | None known | Not applicable until one exists; add it to the log when it does |
| Provider-managed (Supabase) | The free plan has no downloadable daily backups or point-in-time recovery (confirm in the dashboard: Database, Backups). A paid plan would add provider backups with the provider's own retention, which Chavrusa Link cannot shorten | Not controllable. If a paid plan is ever used, the policy wording must say so |
| Storage photo files | Not in any backup | Not applicable |

### Procedure (owner: Zalman; Claude prepares the commands and the reminders)
1. Keep a log of every backup and every copy: date, folder, who holds the passphrase, each place the portable file was copied. (Start it by listing the two existing folders below.)
2. Every month, list backups with their age (read-only): `Get-ChildItem C:\Users\zalma\ChavrusaBackups -Directory | Select Name,LastWriteTime`.
3. A backup older than 90 days is deleted together with every logged copy of its portable file, EXCEPT the newest verified backup, which is always kept so a recovery is possible. Deleting the folder is a destructive action: Zalman does it, or approves it first, each time. Nothing is deleted automatically.
4. Before deleting, make a newer verified backup if the newest is more than 30 days old.

### Recovery safeguards
- A restore must never silently bring a deleted member back. Every account deletion is recorded in the deleted-account ledger, which lives in Storage and so survives a database restore; after any restore run the reconciliation in `restore-reconciliation.md`. Keep an export of the ledger with each backup.
- The backup folder is never uploaded to a third party; a restore is run into a disposable database first (see "Restore drill").
- The passphrase is held only by Zalman, in his password manager.

### Log (to maintain)
| Backup | Taken | Copies of the portable file | Delete on or after |
|---|---|---|---|
| `2026-12-17_170058` (before 0063; no portable copy) | 2026-12-17 | none | 2027-03-17, unless it is the newest verified backup |
| `2026-12-17_221612` (before 0066-0069; portable copy made) | 2026-12-17 | Zalman to list any second device | 2027-03-17, unless it is the newest verified backup |
Nothing is to be deleted on 2026-12-17 or 2026-12-18 (Zalman's instruction).

### Operating the policy (monthly, about 5 minutes)
1. Run the read-only report: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\ops\backup-retention-report.ps1`. It lists each backup's age and says KEEP or "eligible for deletion". It never deletes.
2. If the newest backup is more than 30 days old, take a fresh verified backup first (`chavrusa-backup.ps1`), and save a ledger export beside it (see `restore-reconciliation.md`).
3. For each backup the report marks as older than 90 days: decide, delete the folder AND every logged copy of its portable file, and update the log below. Never delete the newest backup.
4. Confirm in the Supabase dashboard (Database, Backups) that no provider-managed backups or point-in-time recovery were switched on. If they ever are, the Privacy Policy sentence about backups must be re-checked, because Chavrusa Link cannot shorten a provider's retention.

### What remains with the owner (cannot be done from code)
- Running step 1-3 each month (a calendar reminder is the whole mechanism; nothing deletes automatically).
- Recording every second place a portable copy is stored (another computer, a cloud drive, a phone). A copy that is not in the log cannot be expired, so a universal 90-day statement cannot be made until the log is complete.
- Holding the portable-file passphrase; it is not stored anywhere I can read.
- Approving each deletion of an old backup. Nothing was deleted on 2026-12-17 or 2026-12-18.

### Why the Privacy Policy does not yet say "90 days" for backups
The policy sentence is: deleted information "may remain temporarily in our secure backups ... until those backups expire or are deleted". It becomes an unconditional 90-day maximum only when (a) the monthly routine above has run for at least one full cycle, (b) the log lists every copy, and (c) the provider-backup check in step 4 is clean. Until then it is deliberately conditional.
