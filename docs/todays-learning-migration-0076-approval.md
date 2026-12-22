# Migration 0076 — approval request and paste prompt (Today's Learning program choices)

Status: PROPOSED. Not applied. Needs Zalman's approval, then Local executes. PR #186 stays unmerged until the licensing review closes (no separate feature flag).

## What it does (plain language)
Adds one small table, `public.learning_programs`, that stores which Today's Learning programs a member hides and whether the card is hidden entirely. Nothing existing is changed or migrated: no rows are created, no member's data is touched, `learning_settings` (time zone, Israel/Diaspora) is untouched.
- Members can read and delete only their own row (row-level security). Nobody writes directly; saving goes through `learning_programs_save()` (signed in, Learning Center gate open, `may_interact()`, keys validated, per-member lock).
- Re-declares two existing functions with one added piece each: `learning_export()` also returns the member's program choices, and `learning_delete_all()` also deletes them. Everything else in those two functions is identical to 0064 (diffed).
- Adds helper `private.learning_program_keys_ok(text[])`.
Risk: low. Additive table; the only edits to live objects are the two `create or replace function` statements, which keep their signatures and grants. If the table is absent the app falls back to defaults (so merging before applying does not crash), but "Choose programs" cannot save.

Numbering (checked 2026-12-22): main has 0075 (applied), 0077 and 0079 (merged, not applied); 0076 is free. Recheck `ls supabase/migrations` and the production ledger right before applying.

Tested: 9 migration tests in a local PostgreSQL stand-in (`PGLITE_DIR=/tmp/pg node --test scripts/test-learning-programs-db.mjs`): re-run safe, gate and suspended/unconfirmed members refused, validation, independent choices, no settings row created, no direct writes, owner-only reads, export and delete-all, cascade on profile delete.

## Paste prompt for Claude Code Local (plain text)

You are applying one reviewed migration to the Chavrusa production Supabase project. Zalman has approved it in this conversation. Do exactly this and nothing else.

1. In the Chavrusa repo, check out branch claude/todays-learning (PR #186, do not merge it) and read supabase/migrations/0076_learning_program_choices.sql from the file itself; do not retype or paraphrase it.
2. Confirm the number: list supabase/migrations on main and the production schema_migrations ledger. 0076 must be unused and 0075 applied. If not, stop and report.
3. Take the same pre-migration backup you used for the earlier migrations (database backup or point-in-time marker), and confirm it exists before continuing. Record its identifier.
4. Before applying, record: whether public.learning_programs exists (expected: no); the current definitions of public.learning_export() and public.learning_delete_all() (save them as the rollback copy; they should equal migration 0064's).
5. Apply the file with apply_migration (it runs in one transaction).
6. Verify and report each result:
   a. public.learning_programs exists, RLS enabled, exactly two policies (select, delete) both for own row, grants: authenticated select and delete only, anon nothing.
   b. functions exist: public.learning_programs_save(text[], boolean), private.learning_program_keys_ok(text[]); learning_programs_save is executable by authenticated, not by anon or public.
   c. learning_export() now contains the key 'programs'; learning_delete_all() returns a 'programs' count (check the definitions, do not call delete_all on real members).
   d. As anon, calling learning_programs_save('{}', true) fails; no rows exist in learning_programs; learning_settings row count unchanged from before.
   e. Run the Supabase advisors (security and performance) and report anything new about learning_programs.
   f. The schema_migrations row for 0076 exists.
7. Do not run any test that writes as a real member. Do not change flags, secrets, other functions or other tables.
8. Rollback only if verification fails and Zalman agrees: drop function public.learning_programs_save(text[], boolean); drop table public.learning_programs; drop function private.learning_program_keys_ok(text[]); then restore learning_export() and learning_delete_all() from the copies saved in step 4. Report before and after.
9. Report back: backup id, each verification result, advisor output, and the ledger row.
