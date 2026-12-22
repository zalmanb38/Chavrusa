# Today's Learning: release readiness (PR #186)

Single place for what stands between the PR and release. Updated 2026-12-22. Status words: PROPOSED, BUILT, TESTED, MERGED, LIVE, APPLIED.

## What ships (TESTED, not merged)
Core programs, all checked against Chabad.org golden dates (14, plus the Dec 9-10 pair Local reports as matching): Chumash (ordinary weeks and Pesach/Shavuos weeks), Tehillim monthly, Tanya, Rambam 1 and 3 chapters, Sefer Hamitzvos, Daf Yomi, Mishnah Yomi. Placement: top of My Learning. Program selection, day navigation, four languages, Hebrew RTL. Rendered on desktop and mobile.

## What stays hidden (gated; does not block the core)
Weekly Tehillim, Hayom Yom (30 Cheshvan, 30 Kislev, plain-year Adar), Chumash portion on Yom Tov, combined-parsha and Tishrei weeks (shows a Chabad.org link instead). Each is one line in `PROGRAM_STATUS` (schedule.ts) or the `basis` logic. The core can ship with all of these hidden, and that is the recommended release.

## Release requirements
| # | Requirement | Status | Blocks core release? |
|---|---|---|---|
| 1 | Zalman approves and Local applies migration 0076 (`supabase/migrations/0076_learning_program_choices.sql`, new table `learning_programs`, additive, no existing data touched). Numbering checked: 0075 applied, 0077 merged unapplied. Recheck against main and the production ledger right before applying | PROPOSED | **Yes, recommended before merge.** Without the table the app shows defaults, but "Choose programs" cannot save and says so |
| 2 | Legal review of Hebcal (Vercel hosting, third-party developer access). The app no longer runs Hebcal; open points: GPL packages installed as dev dependencies, and the derived parsha year-type table. Fallback if counsel objects: remove the packages and freeze the oracle results as a fixture file, no user-facing change | TESTED engineering side, review PENDING | **Yes** (Zalman's standing requirement) |
| 3 | Merge approval. There is no separate Today's Learning flag: the Learning Center is already live, so merging shows the card to every member who has it | PENDING | Yes |
| 4 | Chabad.org checks for Local (`/mnt/project-files/todays-learning/chabadorg-handoff-for-local.md`): Dec 9-10 reported matching (evidence file not yet seen by this thread); the other four dates, Hayom Yom, weekly Tehillim, combined parshiyot, Yom Tov, Tishrei, Israel, section links, nightfall | PARTLY DONE | **No.** They only decide what can be un-gated later |
| 5 | Public Today's Learning page or homepage card | deferred until after launch | No |

## After approval, in order
1. Local applies 0076 (read the SQL from the repo file; probes in `scripts/test-learning-programs-db.mjs` list what to verify).
2. Merge PR #186 (squash), smoke check the Learning page signed in, in English and Hebrew.
3. Un-gate programs one at a time as Local's evidence arrives, each its own small PR with the golden dates added to `scripts/test-today-learning.mjs`.
