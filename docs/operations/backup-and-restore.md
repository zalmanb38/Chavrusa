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
