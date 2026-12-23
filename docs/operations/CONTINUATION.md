# Local continuation record

Local's checkpoint. The standing directive is in [CONTINUOUS-DEVELOPMENT.md](./CONTINUOUS-DEVELOPMENT.md); releases and migrations are in `RELEASE-QUEUE.md`. Cloud's status board is not readable from Local.

## Automatic resumption: what is actually available (checked 23 December)
| Mechanism | State |
|---|---|
| Desktop app scheduled task (recurring) | Supported by the app, but creating it was **blocked by the permission system**. Not set up. Needs the owner. |
| Manual desktop task `chavrusa-resume-drill` | Created; harmless self-test. Running it from a session was blocked; the owner can press "Run now". **Resumption not yet demonstrated.** |
| Session timers / loop wake-ups | End with the session; they do not survive a usage limit or a closed app. |
| Cloud scheduled routines | Not set up and not verified from Local. A cloud run cannot see local files or the production database. |
| Single-owner lock | `~/.claude/chavrusa-continuation/lock.mjs` (check / claim / release; a claim over 45 minutes old counts as interrupted). Tested. |

Until a timed task exists, resumption needs one message from the owner. Any session then starts here.

## Current state (23 December, night)
- **Released:** `main` = 10dbe19 (live). Migration 0086 applied and verified in production; staging pending.
- **On `release-next`, not released:** Hebrew titles and search, library batches, caching, suspension enforcement, 0086 files, and tonight's design fixes.
- **Assigned:** Local: Library pages, My Learning, My Shelf, Profile, Admin, releases and visual acceptance. Cloud: Browse, Suggested, Requests, mobile navigation and its open PRs. Library media session: catalogue.
- **In progress:** 49-item reconciliation fixes, starting with regressions, then banners and filters, navigation selectors, page-by-page audit.
- **Pending validation:** visual check of every design fix on desktop, phone, dark, Hebrew, French, Spanish; independent review.
- **Required approvals:** recurring resume task; 0082, 0084, 0085, 0087, 0088; frequency choices 4 to 6 (database change); staging 0086.
- **Blockers:** "Section K" of Cloud's security script not received; the owner-approved "Option A" wording was never located.
- **Exact next action (saved 23 Dec 14:40 UTC, weekly allowance at 98%, resets 24 Dec 02:00 UTC):** (1) build release-next and look at every page changed since 10dbe19, including Cloud's #264-#275, in 4 languages, phone and desktop, dark. Local has not seen Cloud's work, nor re-looked at its own after the merges; (2) reference selectors: Cloud's #272 did Tanach Perek, check Possuk, Mishnayos, Daf/Amud, Rambam; (3) My Shelf, Profile, Admin; (4) release after the visual pass. Do not start (2) or (3) without checking RELEASE-QUEUE for Cloud's ownership.
- **ProfileForm beginner panel (23 Dec, Cloud, PR #235 on release-next):** Zalman chose Option 2: ONE six-option 'Not sure where to start?' panel (Chumash, Tehillim, Mishnah, Pirkei Avos, Halacha, Chassidus), shown when no subject is ticked or level is Beginner. PR #273's `SubjectStartHere` row and its startHere* strings were removed in #235 (no pending wording from #273). 21 subjects; migration 0083 applied (ledger 20261223003339). Local's profile pass: rebase around this one conditional in the subjects fieldset.
