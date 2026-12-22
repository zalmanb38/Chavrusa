# Today's Learning: four more daily programs

Added 2026-12-22 for the wider Orthodox community. The four programs are **off by default** and appear only when a member switches them on under Customize, so the default panel is unchanged (`OPT_IN_KEYS` in `src/lib/learning-center/programs.ts`). Each program is computed by Chavrusa's own code
(`src/lib/today-learning/own/cycles-more.ts`, tables in `more-data.ts`, adapted from `@hebcal/learning` 6.13.2 under
BSD-2-Clause, notice kept) and checked against **Sefaria's own calendar service** (`/api/calendars`), an independent
implementation, on 54 dates spread over 2018 to 2029 (`scripts/fixtures/more-programs-sefaria-check.json`,
`scripts/test-more-programs.mjs`, which also runs on every `npm test`).

| Program | Rule | Verified | Limits (no row shown) |
|---|---|---|---|
| Daf a Week | one Bavli daf Sunday to Shabbos, cycle from 6 Mar 2005 | 54/54 | none |
| Yerushalmi Yomi (Vilna) | one daf a day, none on Yom Kippur and Tish'a B'Av | 54/54 where Sefaria has a reading | Horayot and Niddah (32 days a cycle): Sefaria returns nothing for them, so unverified and left out |
| Arukh HaShulchan Yomi | 1,719-day cycle from 29 May 2020 | 54/54 | before 29 May 2020 |
| 929 | one chapter Sunday to Thursday, cycle 2 began 15 Jul 2018 | 54/54 | Friday and Shabbos; after the 4th cycle (April 2029, Sefaria publishes no 5th); before 15 Jul 2018 |

Links go to Sefaria's exact reference for the day (the same publisher the Daf Yomi row already uses for the page).

Not added, and why: Tanakh Yomi (seder cycle, no per-day Sefaria cross-check done), Kitzur Shulchan Aruch Yomi, Chofetz
Chaim Yomi, Dirshu Amud Yomi (publisher-specific schedules, no independent source), Halakhah Yomit (Sefaria's own
schedule, no second source). Proposed for a later round if wanted.

## Database
Migration `0081_learning_programs_more_keys.sql` (applied in production 2026-12-22, ledger 20261222224948) widened the
allowed keys in `private.learning_program_keys_ok()` from 10 to 14. It changed no table, column, policy, grant or row.
The member's choice is stored in the existing `hidden_programs` list: for the original programs a key means "hidden"; for
the four opt-in programs a key means "switched on" (so no further migration and no change to anyone's saved choices).
