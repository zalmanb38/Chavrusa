# Standing directive and continuation record

Index for any new session, agent or worktree. Details stay in the existing records: `RELEASE-QUEUE.md` (releases, migrations, Cloud coordination), `production-refinement.md` (design checkpoint), and the owner's master register (kept privately).

## Standing directive (owner, 23 December 2026; in force until the owner changes it)
- Finishing one assignment is not finishing the project. While authorized work remains, take the next highest-priority item without waiting to be told. Routine development, design, research, testing and implementation decisions are delegated.
- On any interruption (usage, context or service limit): preserve work, record the exact next action here, keep unfinished items and their order, and resume when capacity returns where the platform supports it. Never bypass limits, create paid usage, poll aggressively or use unsupported sign-in methods.
- Priority: 1 security and launch-critical defects; 2 functionality and design completion; 3 mobile and cross-device; 4 independent visual and technical QA; 5 Torah Library; 6 AI Chavrusa; 7 accessibility and Yiddish; 8 performance and scale. If blocked, move to the next independent item. No invented work.
- Passing tests is not acceptance: look at the rendered page. Report implemented, tested, independently validated, integrated, deployed and production-verified as different things.
- One implementation owner per task across Claude Code Local, Cloud and Codex. Consolidated reports; interrupt the owner only for a consequential decision or a real blocker.
- Separate owner approval is still required for consequential security or database changes, destructive operations, spending, external communication, app-store publication and unreleased feature activation. Automatic resumption authorizes none of these.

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
- **Assigned:** Local: visual quality and design completion of all pages; releases. Cloud: its open PRs (#235, #240, #242, #251, #257); please no design work on pages without saying so in the queue. Library media session: catalogue.
- **In progress:** 49-item reconciliation fixes, starting with regressions, then banners and filters, navigation selectors, page-by-page audit.
- **Pending validation:** visual check of every design fix on desktop, phone, dark, Hebrew, French, Spanish; independent review.
- **Required approvals:** recurring resume task; 0082, 0084, 0085, 0087, 0088; frequency choices 4 to 6 (database change); staging 0086.
- **Blockers:** "Section K" of Cloud's security script not received; the owner-approved "Option A" wording was never located.
- **Exact next action:** finish and visually check the subject-page fixes, commit, then banners and All Resources filters.
