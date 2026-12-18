# After a database restore: keeping deleted members deleted

**When to use this:** any time the production database is restored from a backup or dump (a disaster, a bad migration, a rehearsal that touches production). A restore rolls the database back to the backup's date, so a member who deleted their account AFTER that date comes back, with their profile, unless they are removed again. This procedure does that, safely.

## How it works
- Every account deletion (a member's own, or an administrator's) first writes a tiny file, `<account id>.json`, to a private Storage bucket named `deleted-account-ledger` (migration 0073). If that file cannot be written, **the account is not deleted** (the member sees a generic error and nothing changes).
- The file holds only `{ v, id, started_at, completed_at }`: an account id and two timestamps. No name, email or profile data.
- `started_at` is written before the deletion; `completed_at` after the account is gone. A file with no `completed_at` means the deletion was interrupted (or is still running).
- It is in Storage, not in the database, **so a database restore does not roll it back**. Only the server (service role) can read or write it; members and the public cannot (tested in CI).

## Procedure after a restore
1. Make sure the app is not taking traffic you care about, or accept that a restored account is briefly visible until step 3.
2. Set the two values in a terminal of your own (never paste them into a chat): the project URL and the service-role key from the Supabase dashboard (Project Settings, API):
   ```powershell
   $env:SUPABASE_URL = "https://<project>.supabase.co"
   $env:SUPABASE_SERVICE_ROLE_KEY = "<service role key>"
   ```
3. Look first (a read-only report, removes nothing):
   ```powershell
   node scripts/reconcile-deleted-accounts.mjs
   ```
   Each ledger entry is classified:
   | Status | Meaning | Action |
   |---|---|---|
   | `absent` | no such login: normal | none |
   | `revived` | the login exists, its deletion had completed, and it was created before the deletion began: the restore brought it back | removed by `--apply` |
   | `interrupted` | the login exists and the deletion never completed | reported; removed only with `--complete-interrupted` (the member may have changed their mind) |
   | `newer_account_kept` | the login was created AFTER the entry's start time: a legitimate new account | never removed |
   | `invalid_entry` | the file is malformed or its name does not match its id | reported, never acted on |
4. If the report looks right, remove the revived accounts:
   ```powershell
   node scripts/reconcile-deleted-accounts.mjs --apply
   ```
   It refuses to remove more than 25 accounts in one run (override with `--max N` only after checking the numbers). Add `--complete-interrupted` to also finish interrupted deletions. Removal uses the same login deletion as the app (profile, requests, messages and sessions cascade); photo files of removed accounts are deleted too.
5. Run the report again: every entry should now say `absent`.
6. Then follow the normal "If production data is damaged" steps in `backup-and-restore.md`.

## Two different losses, two protections
| What was lost | What protects you | How |
|---|---|---|
| The database is restored from an older backup (Storage is untouched) | The ledger bucket, which the restore cannot roll back | Procedure above |
| The ledger bucket is lost or rebuilt (a new project, a deleted bucket) | A saved copy of the ledger | `--import` (below) |
Both copies exist: (1) the JSON export saved with each backup, and (2) the object listing inside every database backup itself: the backup includes the `storage` schema, so `storage.objects` holds each entry's file name (the account id) with its created and updated times, even though the file contents are not in it.

### Saving the export (with every backup)
```powershell
node scripts/reconcile-deleted-accounts.mjs --export "$env:USERPROFILE\ChavrusaBackups\<backup folder>\deleted-account-ledger.json"
```
(Needs the two environment values from step 2 above. Ids and timestamps only, no personal data.) If you cannot run it, the listing inside the database backup is the fallback.

### Rebuilding a lost bucket
1. Make sure the bucket exists (apply migration 0073 if the project is new).
2. From the export: `node scripts/reconcile-deleted-accounts.mjs --import "<path>\deleted-account-ledger.json"`
3. From a database backup instead: restore it into a scratch database, run `select name || '|' || created_at || '|' || updated_at from storage.objects where bucket_id = 'deleted-account-ledger';` into a text file, and pass that file to `--import`.
4. Import only creates MISSING entries and never overwrites an existing one, so running it twice is harmless. Then run the normal report; every restored account shows as `revived` or `interrupted`.

### Interrupted or completed?
- A **completed** deletion has `completed_at` set. If the login exists again after a restore, the report says `revived`.
- An **interrupted** deletion has no `completed_at`: the account was being deleted when something failed or crashed. The report says `interrupted` if the login still exists, and nothing is removed without `--complete-interrupted`. A failed deletion that the app knows failed withdraws its own entry, so a lingering interrupted entry means the process stopped abruptly: check with the member (or the admin log) before completing it.
- In a database listing (no file contents) an entry whose updated time equals its created time was never rewritten, which means interrupted; a later updated time means completed. When in doubt the import reads it as interrupted, the safe side (reported, never removed automatically).

## Protections, and what is not covered
- **Interrupted deletions:** the `started_at` entry is written first; a crash leaves it without `completed_at`, which the report shows as `interrupted`. A deletion that definitely failed withdraws its own entry.
- **Unauthorized access:** private bucket, no policies for members or the public; ids and timestamps only. An id on its own names nobody, but together with an OLD backup it could identify a former member, so treat the export like a backup: keep it private and delete it when its backup is deleted.
- **Accidental removal of new accounts:** an account created after the entry's start time is never removed; there is a per-run limit; the default is read-only; ids in the files must be valid UUIDs matching the file name.
- **Not covered:** a restore that goes back before this feature shipped (2026-12-18) cannot know about earlier self-deletions; none existed (self-delete has been switched off) and administrator removals before today are not in the ledger. Administrator removals from before 0073 are recorded without names in `admin_actions`.

## Rehearsal (synthetic data only)
The CI workflow "Account deletion integration" runs this against a disposable local Supabase stack on every change to the files involved: a restored account is removed again, a newer account is not, an interrupted deletion needs the extra flag, the limit holds, and members and the public cannot read or write the ledger. Unit tests (`scripts/test-deletion-ledger.mjs`) cover the classifier and the failure cases.
