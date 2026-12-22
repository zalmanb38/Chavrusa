# Today's Learning

Built as part of the Learning Center (`/learning`, still behind `LEARNING_CENTER=1`). Nothing here changes that flag,
the database, or any production setting.

## Files and ownership

| File | What |
|---|---|
| `src/lib/today-learning/schedule.ts` | Calendar engine. Server only (imports Hebcal, GPL-2.0-or-later; never import it from a client component). |
| `src/lib/today-learning/zone.ts` | Which civil date is "today" for a member without a saved time zone. |
| `src/components/learning/TodayLearning.tsx` | The panel (server component). |
| `src/components/learning/TodayZone.tsx` | Only when no time zone is saved: passes the browser's date once as `?d=` (display only) and offers "Save this time zone?"; saves only on the member's click, through the existing settings API. |
| `src/app/[locale]/learning/page.tsx` | Mounts the panel above "Continue learning" (one query added, nothing else touched). |
| `messages/*.json` → `TodayLearning` | New wording, four languages. Labels reuse `Topics.*` and `Learning.loc*`. |
| `scripts/test-today-learning.mjs` (+ `fixtures/today-learning-tehillim.json`) | 28 tests, run by `npm test`. |

Not touched: Library catalogue, shared Royal styles, `LearningHeader`, `learning-center/*`, settings form.

## How each program is computed

The learning day is the member's **local civil date** (saved Learning Center time zone, else the browser's date). Chabad.org
does the same: after nightfall its page still shows the civil date's Hebrew day. The Hebrew date is derived from that date.

| Program | Source | Checked |
|---|---|---|
| Chitas Chumash | Hebcal `Sedra` (Israel or diaspora) for the coming Shabbos; if that Shabbos is Yom Tov or Chol Hamoed, the next regular parsha. Portion = weekday (Sunday 1st ... Shabbos 7th) | 13 Chabad.org dates incl. Erev Pesach and Shavuos II; Israel vs diaspora 12 and 19 Jun 2027 |
| Tehillim monthly | Hebcal `dailyPsalms` (Hebrew day; 29-day months end 140-150; Psalm 119 split 96/97) | all 30 days vs the published table; every Hebrew month for 5 years tiles 1-150 exactly; 13 Chabad.org dates |
| Tehillim weekly | Fixed table (Sun 1-29, Mon 30-50, Tue 51-72, Wed 73-89, Thu 90-106, Fri 107-119, Shabbos 120-150) | tiling test only; Chabad.org's page shows the monthly cycle only |
| Tanya | Hebcal `tanyaYomi` (Hebrew date and year type) | chapter and part vs Chabad.org on 13 dates; leap-year Adar II |
| Rambam 1 and 3 chapters | Hebcal `dailyRambam1` / `dailyRambam3` | 13 dates; book boundary (Oaths to Vows, 24 Dec 2026); restart 8 Jan 2027; two-book days |
| Sefer Hamitzvos | Hebcal `seferHaMitzvot` (339-day cycle, restarts 8 Jan 2027 with the 3-chapter cycle) | day number and mitzvos on 13 dates; full 340-day walk |
| Hayom Yom | Hebrew month and day only; Chabad.org's page picks the entry | not computed (see open items) |
| Daf Yomi | Hebcal `DafYomi` (continuous civil-day cycle; cycle 15 starts after Niddah 73, 8 Jun 2027 is Berachos 2) | Sefaria dates 17 to 22 Dec 2026, Niddah 71-73 |
| Mishnah Yomi | Hebcal `MishnaYomiIndex` (two mishnayos) | one date |

Ten years of civil days (3,653 x 2 locations) produce a complete schedule with no throw and no gap.

## Links

- Chitas, Rambam, Sefer Hamitzvos: Chabad.org's Daily Study page for the date (`/dailystudy/default.asp?tdate=MM/DD/YYYY`, the pattern read in a real browser on 2026-12-17). No other Chabad.org address is guessed.
- Daf Yomi and Mishnah Yomi: Hebcal's own links (Sefaria, or dafyomi.org for Kinnim/Midos).
- Torah Library: no per-day Library links yet; see open items.

## Deliberate limits (all listed so nobody has to rediscover them)

0. **Chitas follows the Chabad calendar, not the synagogue reading.** A portion is shown only for patterns seen on Chabad.org: an ordinary single parsha week, and Pesach/Shavuos weeks (next regular parsha). Combined parshiyot and Tishrei weeks (Rosh Hashana to Simchas Torah) show the Chabad.org link instead (`chumash.basis`).
1. **No verse ranges for Chumash.** Chabad.org's division is not the standard aliyah division: Vayigash 5th is 46:8-27 on Chabad.org, 45:28-46:27 in Hebcal. The panel shows parsha and portion number and links to Chabad.org for verses.
2. **Yom Tov days show no Chumash portion** (a link to Chabad.org instead). Chabad.org's Yom Tov rule was not observed.
3. **Combined parshiyot** (e.g. Vayakhel-Pekudei) show the combined name and the weekday portion; Chabad.org's split for those weeks is unverified.
4. Hayom Yom shows only the Hebrew date; entry mapping for a plain-year Adar and for 30-day Cheshvan/Kislev is unverified.

## Unresolved questions (need Zalman or a browser session on Chabad.org)

- Chabad.org was behind a Cloudflare check again on 2026-12-22 (Tishrei 5788 pages); not bypassed. Still unverified: Tishrei/Sukkos/Simchas Torah weeks, Israel toggle on Chabad.org, 1 Adar II, a plain-year Adar, Tehillim weekly, Chumash verses.
- The Hebcal 3-chapter restart days are labelled "Transmission of the Oral Law 1-21, 22-33, 34-45" and "Positive Mitzvot 1-83, ..."; Chabad.org calls them Introduction / Positive Commandments, Parts 1-3. Same days, different labels.
- Licence and dependency recommendation: see the next section.

## Proposed database requirements (nothing applied, nothing drafted as a migration)

None are needed for this PR: the panel uses the existing `learning_settings` (location, time zone). Possible later work, each
needing Zalman's approval and the next free migration number from main:

- `learning_settings.programs text[]`: which programs a member sees (today all are shown).
- `learning_settings.day_turns_at_nightfall boolean`: optional Hebrew-day turn at nightfall for Hebrew-date programs.
- Per-day Library links need verified exact-reference mappings from the Torah Library work, not a database change.

## Hebcal: licence and dependency recommendation

Installed: `@hebcal/core` 6.17.2 and `@hebcal/hdate` 0.23.3 (both **GPL-2.0-or-later**), `@hebcal/learning` 6.13.2 (BSD-2-Clause, but it imports the GPL packages). Their only extra dependencies are `quick-lru`, `@hebcal/noaa` and `temporal-polyfill` (MIT). The repo's own calendar code (`scheduled-mail-calendar.ts`) uses only the built-in `Intl` Hebrew calendar and has no calendar dependency.

| Option | Licence exposure | Correctness risk | Effort |
|---|---|---|---|
| A. Hebcal, server-side only (built) | GPLv2 is triggered by *distributing* the code, not by serving pages (it is not AGPL). Safe while Hebcal runs only on the server and the app is never shipped as a distributed package. Hebcal's code never reaches a browser: the engine is a server-only module and the panel is a server component | Lowest: maintained, covers every cycle, our 29 tests pin its output to Chabad.org's | Done |
| B. Built-in `Intl` Hebrew calendar + our own cycle code | None | Medium: Intl gives Hebrew dates and month lengths, but Daf/Mishnah/Rambam/Sefer Hamitzvos/Tanya need data tables (Tanya differs by year type) that would be re-derived | Several days plus a verification pass |
| C. `@hebcal/learning` data copied under BSD-2 + own date maths | Low (BSD data, attribution kept) | Medium: the tables are copied, the sedra/year-type logic is ours | 1-2 days |

**Recommendation: keep A.** The GPL only matters if the code is distributed, and it is not. Conditions, all already true or cheap to keep true: (1) the import stays in server-only modules (a lint or review rule: no `@hebcal/*` import from a `"use client"` file); (2) versions are pinned by `package-lock.json`; (3) `scripts/test-today-learning.mjs` stays the safety net, so a later swap to B or C can be proven identical date by date; (4) if the project is ever distributed (open-sourced, an app bundle, a customer deployment), re-check. This is an engineering reading, not legal advice; a short counsel check is reasonable before the public launch of the panel.

## Chabad.org checks for Dot and Claude Code Local

Chabad.org's Daily Study page (`https://www.chabad.org/dailystudy/default.asp?tdate=MM/DD/YYYY`) is behind a Cloudflare check for scripted access (blocked again 2026-12-22), so each check needs a person's browser. For each, record: date, what Chabad.org shows, what `scheduleFor` returns (run `node` against `src/lib/today-learning/schedule.ts` or compare with the panel), match yes/no. Programs flip from gated to verified in `PROGRAM_STATUS`.

1. **Chumash, Yom Tov and Tishrei:** Rosh Hashana 1-2 Tishrei 5788 (2-3 Oct 2027), Yom Kippur (11 Oct), Sukkos 15-16, Shemini Atzeres/Simchas Torah 22-23 (23-24 Oct), Pesach 15 Nisan 5787 (22 Apr 2027), Shavuos. What does the Chumash with Rashi section show on those days and on the days between them? Today the panel shows no portion on Yom Tov, and the next regular parsha on weekdays whose Shabbos is a festival.
2. **Chumash verse ranges:** for one full ordinary week and one combined-parsha week (Vayakhel-Pekudei 5787, 30 Adar II-7 Nisan, 12-20 Mar 2027), list the seven verse ranges. If Chabad.org's division is a fixed table by parsha, capture it once so verses can be shown.
3. **Israel:** the Israel setting on Chabad.org (Chumash 12 and 19 Jun 2027; any Yom Tov day that differs, e.g. 22-23 Tishrei 5788).
4. **Tehillim:** days 25 and 26 (Psalm 119 split, e.g. 3-4 Shevat 5787... use the 25th/26th of any month), 1 Adar II 5787 (9 Mar 2027), 30 Adar I (7 Mar 2027); and whether Chabad.org publishes a weekly cycle anywhere (gated until yes).
5. **Hayom Yom:** a plain-year Adar (5788, from 1 Adar, about 28 Feb 2028) and a year with a 30-day Cheshvan or Kislev. Which entry does Chabad.org serve on 30 Cheshvan, 30 Kislev, and on Adar in a plain year? Then Hayom Yom can be un-gated.
6. **Rambam, Sefer Hamitzvos:** the 3-chapter and Sefer Hamitzvos restart on 8 Jan 2027 (already seen); also the 1-chapter cycle wrap (about 20 Oct 2029; next restart date from Chabad.org's schedule PDFs) and the Sefer Hamitzvos days that carry an editions note (days 140, 161, 258, 259).
7. **Daf Yomi cycle 15:** a published start date (this build assumes Berachos 2 on 8 Jun 2027, from Hebcal's continuous cycle; the old source showed no data after Niddah).
8. **Nightfall:** whether any Chabad.org section turns to the next Hebrew day at sunset when loaded after dark in another time zone.
