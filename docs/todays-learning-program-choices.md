# Today's Learning: program choices (migration proposal, API and RLS assessment)

Status: built in this PR, **migration NOT applied** and not to be applied without Zalman's approval. Replaces the earlier one-page proposal.

## Behaviour approved by Zalman (Option 1, account-based)
All verified programs on by default; each program independent (Rambam 1 chapter, 3 chapters or both; monthly and weekly Tehillim separately once weekly is verified); restore defaults; hide Today's Learning entirely; collapsed by default; synced across devices; a program that becomes verified later appears for everyone who has not hidden it; saved time zone and Israel/Diaspora choice untouched.

## Design decisions
1. **Hidden list, not a chosen list.** `hidden_programs text[]` stores what the member hid. New programs therefore appear automatically and nobody's existing choices change. A gated program never shows, whatever is stored.
2. **A sibling table, `learning_programs`, not columns on `learning_settings`.** A `learning_settings` row means a time zone was saved, and the page treats it as authoritative (the browser zone is offered only when there is no row). Saving a program choice through `learning_settings_save()` would create a UTC row and quietly switch that offer off. The sibling table follows the same architecture and avoids that. If you prefer columns, they would need `timezone` to become nullable or a separate "saved" marker; I advise against it.
3. **Provisional number 0076**, from the central order set by Zalman and ChatGPT: 0075 confirmed-session security fix (PR #187, whose file is currently named 0076 and is being renumbered), 0076 this migration, 0077 notifications V2. Main ends at 0074. Re-check main, open branches and the production ledger before applying. Never applied.

## What the migration does (`supabase/migrations/0076_learning_program_choices.sql`)
- `private.learning_program_keys_ok(text[])`: pure list check (known keys, no duplicates, at most 10). Executable by `authenticated` and `service_role` only because a CHECK runs with the writer's rights.
- `public.learning_programs(id → profiles on delete cascade, hidden_programs, today_visible, timestamps)` with the CHECK and the shared `set_updated_at` trigger.
- `learning_programs_save(text[], boolean)`: SECURITY DEFINER, empty `search_path`, checks signed in → gate open → `may_interact()` → values, takes the same per-member advisory lock as every other Learning Center write, upserts in canonical order.
- `learning_export()` now includes `programs`; `learning_delete_all()` deletes the row in the same transaction and returns a `programs` count. Settings and shelf behaviour are as in 0064.
- Idempotent, one transaction, `lock_timeout` 5 s. Reversal: drop the function and table, re-apply the 0064 definitions of the two data-rights functions.

## RLS and privilege assessment
| Question | Answer |
|---|---|
| Who can read a row? | Only its owner (`auth.uid() = id`). No other member, no admin policy. Not on `profiles`. |
| Who can write? | Nobody directly: `insert/update` are revoked from `anon` and `authenticated`. Writes go through `learning_programs_save()`; the service role bypasses RLS but is still bound by the CHECK. |
| Can a member write another member's row? | No: the function writes only `auth.uid()`. |
| Gate and standing | Closed learning-center gate, unconfirmed 18+ and suspended members are all refused (tested). |
| Anonymous | No privileges on the table or the function (tested). |
| Delete and export | Owner can select and delete own row; export and delete-all cover it (tested). Account deletion cascades (tested). |
| Sensitivity | A hidden-programs list reveals what the member studies, so it gets the same owner-only treatment as the shelf. |
| Residual | Site operators with database access can read any table, as stated in 0064 and the privacy wording. The privacy page's list of Learning Center data may need one phrase added: wording needs approval, not drafted here. |
| Before the migration is applied | The page falls back to the defaults (the missing-table error is swallowed) and the control is not shown to be saved; saving returns an error from the function. Nothing breaks. |

## Tests
- `scripts/test-learning-programs.mjs` (always runs): validation, defaults on a missing or damaged row, gated programs never show, a newly verified program shows unless hidden, keys in step with `PROGRAM_STATUS` and the migration.
- `scripts/test-learning-programs-db.mjs` (runs 0064 + 0076 for real in PGlite when `PGLITE_DIR` is set; it skips otherwise, like the existing database tests): 9 tests covering re-run, gate/anon/suspended/unconfirmed, database-side validation, independent choices, restore defaults, no settings row created, no direct writes, owner-only reads, service-role CHECK, export, delete-all and cascade. All 9 pass. Writing the test found a real bug (the CHECK called a function the writers could not execute), now fixed.
