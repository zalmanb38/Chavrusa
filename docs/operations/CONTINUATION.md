# Local continuation record

Local's checkpoint. The standing directive is in [CONTINUOUS-DEVELOPMENT.md](./CONTINUOUS-DEVELOPMENT.md); releases and migrations are in `RELEASE-QUEUE.md`. Cloud's status board is not readable from Local.

One record: resumption and claiming rules are in CONTINUOUS-DEVELOPMENT.md section 3. A second session on this computer also checks `~/.claude/chavrusa-continuation/lock.mjs`.

## Current state (24 December)
- **Released:** `main` = 10dbe19 (live). Migration 0086 applied and verified in production; staging pending.
- **On `release-next`, not released:** Hebrew titles and search, library batches, caching, suspension enforcement, 0086 files, and tonight's design fixes.
- **Assigned:** Local: Library pages, My Learning, My Shelf, Profile, Admin, releases and visual acceptance. Cloud: Browse, Suggested, Requests, mobile navigation and its open PRs. Library media session: catalogue.
- **In progress:** 49-item reconciliation fixes, starting with regressions, then banners and filters, navigation selectors, page-by-page audit.
- **Pending validation:** visual check of every design fix on desktop, phone, dark, Hebrew, French, Spanish; independent review.
- **Required approvals:** 0082, 0084, 0085, 0087, 0088; frequency choices 4 to 6 (database change); staging 0086.
- **Blockers:** "Section K" of Cloud's security script not received; the owner-approved "Option A" wording was never located.
- **Exact next action (24 Dec ~04:30 UTC):** RC-VISUAL-AUDIT-01 done and released (evidence in the coordination repo); fixes pushed (b0465b4). Cloud audited the same build as VISUAL-AUDIT-RC-02 (full package and master register readable in that repo): use it, do not re-run a full audit of a build Cloud already audited. Next: reference selectors (Possuk, Mishnayos, Daf/Amud, Rambam), My Shelf design, French/Spanish review of the captures; claim in `claims/` first.
- **ProfileForm beginner panel (23 Dec, Cloud, PR #235 on release-next):** Zalman chose Option 2: ONE six-option 'Not sure where to start?' panel (Chumash, Tehillim, Mishnah, Pirkei Avos, Halacha, Chassidus), shown when no subject is ticked or level is Beginner. PR #273's `SubjectStartHere` row and its startHere* strings were removed in #235 (no pending wording from #273). 21 subjects; migration 0083 applied (ledger 20261223003339). Local's profile pass: rebase around this one conditional in the subjects fieldset.
