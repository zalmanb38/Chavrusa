# Learning Center: staging acceptance procedure (not yet run)

Nothing here is authorized by this file. Each step that changes a database or an environment needs the owner's explicit approval first.

## 0. Gate: confirm the project (read-only)
Stop unless every line is confirmed. Candidate: `chavrusa-preview` (`tjnwhabmbahderazercv`).

- [ ] No real member data: accounts use test addresses only; profiles and messages are test content.
- [ ] Not production: the ref differs from `pjlzngbaroswqgcvynro` (production, denylisted).
- [ ] Separate credentials: its URL and keys appear only in Preview/local settings, never in Production.
- [ ] Previews: the owner accepts that previews using this project will see two new tables and, during step 3 only, an open gate.
- [ ] No added cost: the organisation stays on the Free plan; no branch, add-on or new project.
- [ ] Migrations 0001-0053 are applied (at least `private.may_interact()` from 0050 and `public.set_updated_at()`).

Read-only query for the first and last lines (run in the SQL editor of the staging project only):

```sql
select
  (select count(*) from auth.users) as accounts,
  (select count(*) from auth.users where split_part(email,'@',2) !~* '(^|\.)(example\.(com|org|net)|test|invalid)$') as non_test_addresses,
  (select count(*) from public.profiles) as profiles,
  (select count(*) from public.messages) as messages,
  to_regprocedure('private.may_interact()') is not null as has_0050,
  to_regclass('public.shelf_items') is not null as already_has_0054;
```

`non_test_addresses` above zero needs the owner to say whose they are before going on.

## 1. Apply the migration (approval required)
Apply `supabase/migrations/0054_learning_center_foundations.sql` to staging only. It ships with the gate closed and is safe to re-run.

The number 0054 is provisional. Before any database is touched, reconcile it with the other proposed migrations; if it changes, update the file name in this document and in the scripts that read the file (`scripts/test-learning-center-db.mjs`, `scripts/e2e/supabase-bridge.mjs`).

## 2. Allow the script to target staging (reviewed commit)
Add the ref to `refs` in `staging-projects.json`.

## 3. Real-project checks
Follow the header of `learning-center-staging-check.mjs`: create one-shot accounts A and B, run with `LC_STAGING_GATE=closed`, open the gate (`update private.feature_flags set enabled = true where name = 'learning_center';`), run again with new accounts and `LC_STAGING_GATE=open`, then set the gate back to `false`. This covers what local tests cannot: real JWTs, real PostgREST and parallel connections.

## 4. Browser checks on a staging app with LEARNING_CENTER=1 (approval required)
With a synthetic account, in English and Hebrew, on a phone and a desktop:

1. Save a Sefer, a resource and a bookmark; refresh; open each from My Shelf.
2. Move between two places in a Sefer; each shows its own bookmark state.
3. Change a status and a note; refresh. Turn the network off, change a status: it must go back.
4. Change settings; download; confirm the file; delete all; settings show defaults and the shelf is empty.
5. With a second account, confirm none of the first account's items are visible.
6. Remove `LEARNING_CENTER`: Learning pages disappear; download and delete still work.
7. With a synthetic account that has not confirmed 18+, in all four languages, with the variable set and unset: `/learning/your-data` opens and download and delete work for that account only; every other Learning page goes to the confirmation screen; nothing can be saved or changed.

## 5. Close down
Gate `false`, `LEARNING_CENTER` unset, delete the synthetic accounts, keep both script outputs.

## Pass
Every step passes and the script reports verified cleanup. Production remains a separate approval for the migration, the gate and the variable.
