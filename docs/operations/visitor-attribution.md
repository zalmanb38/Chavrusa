# Advertising & Referrals (migration 0080): review, approval and activation

STATUS: **DEFERRED UNTIL AFTER LAUNCH (Zalman, 2026-12-22).** Merged (#216) and switched off. 0080 is on staging only, not in production. Nothing here blocks the launch.
To resume, start at "Resuming after launch" below. Off unless `ATTRIBUTION_START` is set.
Owner: Claude (Local). Branch: `claude/visitor-attribution`. Design, privacy wording and admin labels approved by Zalman, 2026-12-22. The production migration and activation each need Zalman's go-ahead when this resumes.
Separate from the main website launch: nothing in the launch waits for it. No paid service is involved.

## What it does
- Aggregate monthly totals (UTC) of visits through advertising links, by source and advertisement, and of completed registrations by source, for email and Google alike. Complete means a verified address and a recorded 18+ confirmation.
- Shown to administrators at `/admin/visits`: summary figures, comparison by source, all time or one month.
- Existing links and QR codes work unchanged. A new outlet is one word in `SOURCES` and its name in `OUTLET_NAMES` (`src/lib/attribution/tags.ts`); until then it counts as "Other".

## How members are protected
| Risk | Protection |
|---|---|
| Source tied to a member | The source is added to a total and discarded. The "already counted" mark holds the account id and nothing else, not even a date. |
| Watching the page as someone joins (join dates are on the Users page) | Only finished months are reported. Nothing on the page moves during a month. |
| Small counts | Every figure is rounded down to a multiple of 5. |
| Everyone in a month came from one place, so the count itself tells | A month's registrations are given only when at least 5 came from somewhere other than the largest source. Otherwise the whole month is withheld, which does not say which source was largest. |
| Subtracting totals, sources, advertisements or periods | The database returns no totals. The page adds up the same rounded rows it shows, so subtracting gives back only what is shown. |
| An administrator calling the report directly | All of the above is in the database function, not on the page. |

The cost: while few people register, most months will say "Not shown" for registrations. That is intended.

## Counted once, and never again
An account can be counted for 7 days from its creation. Its mark is deleted only when the account is over 8 days old, judged by the account's own age. So an account without a mark is always too old to be counted. Existing members are excluded by age and by `ATTRIBUTION_START`. Someone who deletes their account and registers again is a new registration and counts again.

## Browser storage
| Where | What | Until |
|---|---|---|
| `sessionStorage` `cl_ad` | Advertisement label and expiry | The tab closes, or 24 hours |
| `localStorage` `cl_ad_wait` | Source and expiry; only for an email sign-up from an advertisement | Counted, or 24 hours |
| `sessionStorage` `cl_ad_done` | "1": this tab's new account was counted | The tab closes, or sign-out |

A browser erases nothing by itself: a note past 24 hours is never used, and the next page opened on the site erases it. If measuring is switched off, a leftover note stays in that browser unused.

## Requests and Vercel usage
- Ordinary browsing, signed out or as an existing member, sends no attribution request. Measured: the same page and API requests with measuring on and off, and no measurable difference in server CPU (figures under Tests).
- An advertising visit costs one small request. A new member costs one per tab, for two days after confirming their address.

## Limits to know about
- Visits are not people. A return in a new tab counts again, and a determined person can still inflate a total slowly (at most 60 a minute, site-wide).
- Someone with direct database or backup access can see exact totals, and by comparing them over time could infer a new member's source while numbers are small. The admin page prevents this; database access cannot.
- An email confirmation opened on another device, or a browser that blocks storage, counts as "No advertising link".
- Keeping the source in the browser is not a cookie, but some European rules treat it like one. **OPEN QUESTION, recorded by Zalman's instruction: resolve with a professional before any advertising in Europe** (European Union, United Kingdom, Switzerland). Ask: does storing the advertisement label in the browser for up to 24 hours need consent first, and does the Privacy Policy say enough? Until it is answered, no European advertising.

## Approval package for the next migration batch
- File: `supabase/migrations/0080_visitor_attribution.sql`, SHA-256 (LF line endings) `2aa3b18fd73290b6d1a797fe7a5147bc33d9fb71a316a99d704a19b52ca962a0`.
- Order: any. It needs only 0048, 0049 and `is_admin()`, all applied. 0076, 0077 and 0079 are applied; 0078 is reserved for the AI Chavrusa policy fix and is unrelated.
- Effect: four new tables and four new functions. Changes no existing table, function, policy or row. Safe before or after the site code, because nothing calls it while `ATTRIBUTION_START` is absent.
- Rollback: `docs/operations/rollbacks/0080-rollback.sql` (deletes the totals).

### Prompt for Local, to use only after Zalman approves
```
Apply migration 0080 (visitor attribution) to production, project pjlzngbaroswqgcvynro.
1. Take a backup with chavrusa-backup.ps1 and verify it. Stop if it does not verify.
2. Confirm the ledger has 0048, 0049 and 0079 and no 0080, and that no table named attribution_* exists.
3. Confirm the file's SHA-256 with LF line endings is 2aa3b18fd73290b6d1a797fe7a5147bc33d9fb71a316a99d704a19b52ca962a0. Stop if it differs.
4. Apply supabase/migrations/0080_visitor_attribution.sql unedited, as 0080_visitor_attribution.
5. Run the read-only check below and report every row. Do not set ATTRIBUTION_START and do not deploy.
```

### Read-only check after applying (every row must say ok)
```sql
select 'row security on four tables' as check, case when count(*) = 4 and bool_and(relrowsecurity) then 'ok' else 'PROBLEM' end as result
  from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'attribution\_%'
union all
select 'no direct table access', case when count(*) = 0 then 'ok' else 'PROBLEM' end
  from information_schema.role_table_grants where table_schema = 'public' and table_name like 'attribution\_%' and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
union all
select 'no policies', case when count(*) = 0 then 'ok' else 'PROBLEM' end from pg_policies where tablename like 'attribution\_%'
union all
select 'visitors can run nothing', case when count(*) = 3 and not bool_or(has_function_privilege('anon', oid, 'execute')) then 'ok' else 'PROBLEM' end
  from pg_proc where pronamespace = 'public'::regnamespace and proname like 'attribution\_%'
union all
select 'members can call only the report', case when string_agg(proname, ',') = 'attribution_report' then 'ok' else 'PROBLEM' end
  from pg_proc where pronamespace = 'public'::regnamespace and proname like 'attribution\_%' and has_function_privilege('authenticated', oid, 'execute')
union all
select 'the mark holds the account id only', case when string_agg(column_name::text, ',') = 'user_id' then 'ok' else 'PROBLEM' end
  from information_schema.columns where table_schema = 'public' and table_name = 'attribution_counted'
union all
select 'nothing counted yet', case when (select count(*) from public.attribution_visits) + (select count(*) from public.attribution_registrations) = 0 then 'ok' else 'PROBLEM' end;
```

## Resuming after launch
Only when Zalman says to resume. Steps 1 and 2 of the table below are done, except the staging email sign-up.
1. **Staging email sign-up (Zalman, about 3 minutes).** Use an address on the Supabase team; the staging email service may refuse others. Open the test address on the protected Preview, sign up, and open the confirmation link in the same browser. Expect one registration, and none added by signing out and in (smoke tests 3 to 5). First check that the Preview still has `ATTRIBUTION_START` and that staging still has 0080.
2. **Fresh verified backup.** Do not reuse `2026-12-22_161824`; it is from before 0081.
3. **0080 on production** with the prompt above. 0081 was applied first, on 2026-12-22 (ledger `20261222224948`). The two do not depend on each other, so 0080 keeps its number and goes in after it.
4. **Final activation approval**, then steps 4 and 5 of the table below.
5. **Before any advertising in Europe:** a professional answer to the open question under "Limits to know about".

## Turning it on
Everything below waits for Zalman's authorization, asked for once as a whole. The feature can stay off at any step.

| Step | What | Where |
|---|---|---|
| 1 | Merge the pull request. This publishes the approved Privacy Policy wording; the feature stays off | Production site |
| 2 | Staging: apply 0080, set `ATTRIBUTION_START` for Preview only, run smoke tests 1 to 5, 8 and 9 | `chavrusa-preview` |
| 3 | Verified backup, then 0080 with the prompt above, in the next database batch. The check must be all ok | Production database |
| 4 | **Final activation approval.** Set `ATTRIBUTION_START` for Production to the current time, e.g. `2027-01-05T15:00:00Z`, and redeploy | Production site |
| 5 | Run the smoke tests straight away | Production site |

Google sign-in is not set up on staging (checked 2026-12-22), so tests 6 and 7 can only be done with real Google at step 5. Setting it up there would need a Google client for staging; not recommended for this alone. For staging, use the protected Preview address in place of chavrusalink.com. Its email service may deliver only to addresses on the Supabase team.

Off: remove `ATTRIBUTION_START` and redeploy.

## Smoke tests at activation
Zalman does the sign-ups; passwords and Google sign-in are his alone. Allow 15 minutes. Two email addresses that have never had an account are needed, one of them a Google account.

The test address uses a source that is not a real advertisement, so it lands in "Other" and no outlet's figures are touched. It is for this test only; do not share it:
`https://chavrusalink.com/en?utm_source=smoke-test&utm_medium=smoke-test&utm_content=smoke-test`

Before starting, and after each step, Local runs this read-only query and notes the numbers:
```sql
select (select coalesce(sum(visits), 0) from public.attribution_visits where source = 'other') as visits_other,
       (select coalesce(sum(registrations), 0) from public.attribution_registrations where source = 'other') as registrations_other,
       (select coalesce(sum(registrations), 0) from public.attribution_registrations) as registrations_all;
```

| # | Do | Expect |
|---|---|---|
| 1 | Private window: open the plain home page, then two other pages | No change |
| 2 | Same window: open the test address, then reload it | visits_other +1, not +2 |
| 3 | **Email:** same window, Sign Up with address 1. Before confirming | registrations unchanged |
| 4 | Open the confirmation link in the same browser, in a new tab | registrations_other +1 |
| 5 | Open two more pages; log out; log back in | No change |
| 6 | **Google:** new private window, open the test address, Continue with Google with address 2, confirm 18+ | visits_other +1, registrations_other +1 |
| 7 | Log out, and log in with Google again | No change |
| 8 | Log in with an existing account, open three pages | No change |
| 9 | Administrator: open Advertising & Referrals | "There is no finished month to show yet" |
| 10 | On a phone: scan one printed QR code | Correct page opens; that source's visits +1 |

If 3 to 8 differ from the table, remove `ATTRIBUTION_START`, redeploy and report it. Other people may use the site during the test, which can move `registrations_all` but not `registrations_other`.
Afterwards delete the two test accounts from their own account pages. Their two registrations stay in "Other" for that month.

## Tests (2026-12-22)
- `node --test scripts/test-visitor-attribution.mjs`: 23 of 23. `RUN_PG_TESTS=1 node --test scripts/test-visitor-attribution-db.mjs`: 17 of 17 on a throwaway PostgreSQL 17 with the whole migration chain, including 25 pairs of databases that differ only in hidden numbers and must give identical reports, an account walked past every expiry limit, and the SQL check above.
- Real browser, stand-in server, synthetic accounts: notes present at 23 h 50 min and erased by the next page after 24 h; email and Google-style sign-ups counted once; page in four languages, phone width, Hebrew RTL and dark; 404 for members, and for everyone when off.
- Ordinary browsing: identical page and API requests with measuring on and off, signed out and as an existing member. Server CPU per page: median 48.1 ms on, 48.1 ms off (12 rounds of 25 pages each, local machine; single rounds vary widely).
- **Full rehearsal on local copies of the real Supabase services** (database 17.12, sign-up service 2.199, API 16.8, test mailbox), with every migration applied: smoke tests 1 to 9 pass, including a real confirmation email opened in a new tab, sign-out and sign-in, and rollback and re-apply of 0080. For Google, an account in the state Google leaves behind (verified, 18+ not confirmed) was used; Google's own screen was not involved.
- That rehearsal found and fixed a fault: Supabase's API refuses an update without a "where", so no visit would have been counted. The migration's hash changed because of it. A test now guards against it.
- Not tested: real Google, and email delivery on the live service. Smoke tests 3 to 7 cover both.
