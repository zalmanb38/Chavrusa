# Weekly seder changes by agreement (migration 0079)

Status: **not applied.** Needs an independent security review, then Zalman's explicit approval.

## Rule (Zalman, 22 December 2026)
Either member can skip, pause or end alone. Changing an agreed learning time needs both.

| Action | Rule |
|---|---|
| Skip a week, pause, end | Alone, at once |
| Restore a skipped week, resume | Alone, at once: it returns to what both agreed |
| First weekly time; a different day, time, length or zone | Suggested; the other member accepts |
| Move one week; put a moved week back to the usual time | Suggested; the other member accepts |

Declining or withdrawing deletes the suggestion and leaves the seder as it was. Suggesting again for the same week (or for the
weekly time) replaces the open suggestion under a new id, so nobody can accept a time they have not seen.

## What the migration does
- New table `recurring_seder_suggestions`: read by the two members, written only by the functions.
- `recurring_seder_save` and the move part of `recurring_seder_exception` now record a suggestion. New `recurring_seder_answer`.
- A skipped week keeps the time it had been moved to. Otherwise skip then restore would undo an agreed move alone.
- A suggestion can only hold what the page shows the other member: whole minutes, a start within the coming week, a zone browsers
  know. The page names the zone when it changes and does not offer Confirm for a time it cannot show.
- Existing sedarim, skips and moves are not changed and count as agreed.

## Also in PR #202: Cancel for a confirmed one-off session
No migration. Either member can cancel, after one "are you sure" step; 0075 already allows it and 0077 records the in-app notice
for the other member. No email or text is sent.

## Order
The site can be deployed before or after the migration. Without the table it saves directly, as it does today; a page left open
from before the migration still works, and what it saves becomes a suggestion. 0079 does not need 0076, 0077 or 0078 (0078 is reserved for the AI Chavrusa policy fix). With 0077 its
notices follow by themselves (tested); without it, a skip or ending is visible on the page but not announced. Two of its notices are
imprecise and are left to notifications V2: accepting a suggestion reads as the accepting member having changed the time, and
restoring a skipped week that had been moved reads as "moved".

## Tests
`RUN_PG_TESTS=1 node --test scripts/test-weekly-seder-agreement-db.mjs` on a throwaway Postgres: rules before and after, members
acting at once, re-run and rollback. Page: `scripts/test-recurring-seder-component.mjs`. Bell: `scripts/test-in-app-notifications.mjs`.
Not run: calls through the real API layer (PostgREST could not be downloaded here), and a signed-in browser.

## Apply
1. Verified backup. Check that the ledger has 0063 and 0075 and does not have 0079.
2. Apply `supabase/migrations/0079_weekly_seder_agreement.sql` from the repository file, unedited.
3. Check: the table exists with row security on and one policy; `authenticated` can only select from it; `anon` cannot execute any
   `recurring_seder_*` function; `private.seder_lock` and `private.seder_active` are not executable by `authenticated`; row counts of
   `recurring_sedarim` and `recurring_seder_exceptions` are unchanged.

## Roll back
`docs/operations/rollbacks/0079-rollback.sql`. Agreed sedarim are kept; open suggestions are deleted.
