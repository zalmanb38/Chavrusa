# Profile visibility and age-range privacy release (migrations 0070-0072, then 0074), 2026-12-18

## What was applied to production, in order
1. Fresh verified backup `C:\Users\zalma\ChavrusaBackups\2026-12-18_084053` (3853 items, 433 rows, 0 differences, portable copy verified), taken after the deleted-account ledger bucket (repo 0073) and before any of the below. Includes the `storage` schema, so the ledger's object listing is inside it.
2. Rehearsal on a disposable no-network copy restored from that backup: 0070, 0071, 0072, 0074 each applied cleanly; row counts unchanged; both probes passed (`profile-visibility-probe.sql`, `age-range-revoke-probe.sql`) plus `age-range-options-probe.sql`. Two probe assertions assumed an empty database and were made robust for a populated one (admin flag set with the guard off; browse-preview card count compared with the real looking count).
3. Production, stage 1: `0070_profile_visibility_by_context`, `0071_age_range_by_context`. Verified: policy mentions is_looking, has_connection_with and i_blocked; both helpers executable by `authenticated`, not `anon`; view `profile_age_ranges` SELECT for `authenticated` only; ledger rows present.
4. Production, stage 2: `0072_revoke_raw_age_range`. Verified: members and anon cannot select `profiles.age_range`, `service_role` can, no table-wide SELECT on `profiles`; `save_profile` upserts the age range from the payload (the words "excluded.age_range" remain only in an explanatory comment, so a plain text search for them still matches).
5. Production: `0074_age_range_options_match_the_site` (constraint list now matches the site plus the legacy values; no data changed).
Applied under these ledger names: `0070_profile_visibility_by_context`, `0071_age_range_by_context`, `0072_revoke_raw_age_range`, `0074_age_range_options_match_the_site`; `deleted_account_ledger_bucket` (repo file 0073) was applied earlier the same day.

## Verified in production after applying (rolled-back transactions; no member data changed)
- A stranger no longer sees the member who is not looking; `profile_age_ranges` returns the same 10 rows as the profile list.
- Raw `age_range` read as a member: blocked; `save_profile` as a real member role works; the view shows the saved value.
- All 17 age-range values the site and legacy list allow save as a member; an invalid value is refused.
- The live site answers 200 for `/en`, `/en/browse`, `/en/profile`, `/en/learning`.
Signed-in browser checks (Browse filters, Map, Suggested, profile dialog, Requests/Blocked list, connections and messaging, own profile Save) are for the Final Design Refinement session with Zalman's accounts; a positive "connection still sees a not-looking member" case could not be shown on production data (there is no such pair today) and was covered by the probe on the restored copy.

## Rollback (rehearsed)
`docs/operations/rollbacks/0070-0072-rollback.sql`, two blocks. Rehearsed on the restored copy: after applying 0070-0072 and both blocks, the age-range column privileges, the save_profile body and ACL, the profiles policy text and the table privileges were byte-for-byte identical to before (19 snapshot lines, no differences). The view and helper functions are deliberately NOT dropped (the deployed app reads the view). Report before using it.
