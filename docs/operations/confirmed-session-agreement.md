# Confirmed sessions change only by agreement (migration 0075)

Status: **applied to production 22 December 2026** by Zalman's local Claude Code after a verified backup. The three functions in
production match this file byte for byte. Site change: PR #191. Supersedes PR #187, which fixed part of the same problem.

## The defect (live since migration 0025)

By calling the API directly, a member could change what the other had agreed to. The site has no button for any of it.

1. Move a confirmed session. It stayed "confirmed"; the other member was not asked or told.
2. Edit the other member's open proposal, leave their name on it, then confirm it.
3. Cancel a confirmed session, reopen it at a new time in the other member's name, then confirm it.
4. Reopen a time the other member had withdrawn, then confirm it. A confirmed session also unlocks contact details,
   so this exposed details the other member had not agreed to share.

## The rules now, for any signed-in member by any route

| Session is | Allowed |
|---|---|
| proposed | The proposer edits or withdraws it. The other member confirms it, turns it down, or counters under their own name |
| confirmed | Cancelling it. Nothing else |
| cancelled | Nothing. Suggest a new time |

**Moving a confirmed session** is a new proposal that names the original (`replaces_session_id`). The original stays confirmed
until the other member confirms the new time; both changes then happen in one transaction. Declining or withdrawing leaves
the original as it was. Only one such suggestion can be open per session. Cancelling the original withdraws it.
An original that has already started is never altered.

Not changed: weekly sedarim (0063). Either member can still skip, move, pause or end one alone. Zalman wants a changed time to
need both; that is separate work with its own migration.

## Order and compatibility

- The deployed site works with 0075 applied, and the new code works without it (it hides the new button until the column
  exists). So either order is safe. **Recommended: migration first**, because that alone closes the defect.
- One new empty column, two small indexes, three trigger functions. No existing row changes. `lock_timeout` is 5 seconds:
  if the table is busy the migration stops without changing anything and can be run again.
- 0076 (learning programs) does not depend on this. 0077 (notifications V2) uses `replaces_session_id`: when a session goes
  confirmed to cancelled while a session replacing it is confirmed, it was **moved**, not cancelled.

## Before applying

1. Check the number against main, open pull requests and `supabase_migrations.schema_migrations`.
2. Take the usual verified backup.
3. Apply `supabase/migrations/0075_confirmed_session_agreement.sql` with `apply_migration`, name `0075_confirmed_session_agreement`.

## After applying (read-only)

```sql
select tgname from pg_trigger where tgrelid = 'public.study_sessions'::regclass and not tgisinternal order by 1;
-- study_sessions_guard_move, study_sessions_guard_update, study_sessions_set_updated_at, study_sessions_settle_move
select count(*) from public.study_sessions where replaces_session_id is not null;  -- 0
select has_function_privilege('authenticated', 'public.settle_study_session_move()', 'execute');  -- false
```

## Rollback

`docs/operations/rollbacks/0075-rollback.sql`. It restores the previous function exactly and removes the column. No session is
deleted and no status changes, and the site needs no redeploy. **It reopens the defect**, so use it only if 0075 breaks scheduling.

## Tests

`RUN_PG_TESTS=1 [POSTGREST_BIN=...] node --test scripts/test-session-agreement-db.mjs` builds a throwaway Postgres with every
migration. It runs the attacks before 0075 (they succeed) and after (refused), two members acting at once, and the rollback.
With `POSTGREST_BIN` it repeats the main cases through the real API layer using the site's own code.
