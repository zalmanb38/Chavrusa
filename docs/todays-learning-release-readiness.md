# Today's Learning: release readiness (PR #186)

Single place for what stands between the PR and release. Updated 2026-12-22. Status words: PROPOSED, BUILT, TESTED, MERGED, LIVE, APPLIED.

## What ships (TESTED, not merged)
Core programs, all checked against Chabad.org golden dates (16: the original 14 plus 9 and 10 Dec 2026, read by Local in a browser): Chumash (ordinary weeks and Pesach/Shavuos weeks), Tehillim monthly, Tanya, Rambam 1 and 3 chapters, Sefer Hamitzvos, Daf Yomi, Mishnah Yomi. Placement: top of My Learning. Program selection, day navigation, four languages, Hebrew RTL. Rendered on desktop and mobile.

## What stays hidden (gated; does not block the core)
Weekly Tehillim, Hayom Yom (30 Cheshvan, 30 Kislev, plain-year Adar), Chumash portion on Yom Tov, combined-parsha and Tishrei weeks (shows a Chabad.org link instead). Each is one line in `PROGRAM_STATUS` (schedule.ts) or the `basis` logic. The core can ship with all of these hidden, and that is the recommended release.

## Release requirements
| # | Requirement | Status | Blocks core release? |
|---|---|---|---|
| 1 | Zalman approves and Local applies migration 0076 (`supabase/migrations/0076_learning_program_choices.sql`, new table `learning_programs`, additive, no existing data touched). Numbering checked: 0075 applied, 0077 merged unapplied. Recheck against main and the production ledger right before applying | PROPOSED | **Yes, recommended before merge.** Without the table the app shows defaults, but "Choose programs" cannot save and says so |
| 2 | Legal review of Hebcal (Vercel hosting, third-party developer access). Engineering has removed Hebcal entirely: no package, no import, no lockfile entry; accuracy frozen as hashes. The year-type table is gone: joined parshiyot are computed from Maimonides' published anchors, and only a short preference order among fitting sets was settled against Hebcal's output. The vendored BSD-2 data keeps its notice (source file, `THIRD_PARTY_NOTICES.md`, test). Details: docs/hebcal-licensing-assessment.md | TESTED engineering side. **ENGINEERING RISK ACCEPTED by Zalman, 2026-12-25 (not formal legal clearance)**, on condition the BSD-2 notice is complete: corrected and verified word for word against the original `@hebcal/learning` 6.13.2 LICENSE (fixture `scripts/fixtures/hebcal-learning-6.13.2-LICENSE.txt`; test in `test-hebcal-boundary.mjs`). Existing content holds (unverified calendar cases, Chabad.org content link-only) are retained. Item closed for launch purposes. | No further review needed unless a substantive concern emerges |
| 3 | Merge approval. There is no separate Today's Learning flag: the Learning Center is already live, so merging shows the card to every member who has it | PENDING | Yes |
| 4 | Chabad.org checks for Local (`/mnt/project-files/todays-learning/chabadorg-handoff-for-local.md`): Dec 9-10 verified and in the tests (`docs/evidence/todays-learning-chabad-check-2026-12-22.md`). Chabad.org shows the page unsigned only for about 30 days and rate-limits bursts, so the rest needs a signed-in browser (Zalman signs in; Claude never types credentials) and one page at a time: the other four dates, Hayom Yom, weekly Tehillim, combined parshiyot, Yom Tov, Tishrei, Israel, section links, nightfall | PARTLY DONE | **No.** They only decide what can be un-gated later |
| 5 | Public Today's Learning page or homepage card | deferred until after launch | No |

## After approval, in order
1. Local applies 0076 (read the SQL from the repo file; probes in `scripts/test-learning-programs-db.mjs` list what to verify).
2. Merge PR #186 (squash), smoke check the Learning page signed in, in English and Hebrew.
3. Un-gate programs one at a time as Local's evidence arrives, each its own small PR with the golden dates added to `scripts/test-today-learning.mjs`.

## Final SQL review of 0076 (22 Dec 2026) and post-merge smoke list

Review: additive only (one table, one helper, `create or replace` of two functions with unchanged signatures, grants and behaviour plus one added key each). Guarded by a precondition check for 0064, 5 s lock and 30 s statement timeouts, one transaction, re-runnable. RLS owner-only; no insert or update grant; the writer is a gated SECURITY DEFINER function with an empty search_path; the helper is immutable and not executable by anon. Header comment still says "PROPOSED, NOT APPLIED"; harmless, and left alone so the approved checksum does not change.

Smoke list after 0076 is applied, then merge (minimal hosted requests, as a signed-in member, once each):
1. My Learning loads with the Today card at the top (English; then Hebrew once for RTL).
2. Previous and next day buttons change the date; "Today" returns.
3. "Choose programs": hide one program, save, reload (it stays hidden); restore it.
4. Settings link still opens the time zone and Israel/Diaspora controls and keeps their saved values.
5. Export from Settings contains `programs`.
Nothing else: no load tests, no emails.
