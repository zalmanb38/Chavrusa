# Today's Learning

Built as part of the Learning Center (`/learning`, still behind `LEARNING_CENTER=1`). Nothing here changes that flag,
the database, or any production setting.

## Files and ownership

| File | What |
|---|---|
| `src/lib/today-learning/schedule.ts` | Calendar engine. Server only (imports Hebcal, GPL-2.0-or-later; never import it from a client component). |
| `src/lib/today-learning/zone.ts` | Which civil date is "today" for a member without a saved time zone. |
| `src/components/learning/TodayLearning.tsx` | The panel (server component). |
| `src/components/learning/TodayZoneSync.tsx` | Passes the browser's date once as `?d=` when no time zone is saved. Stores nothing. |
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

1. **No verse ranges for Chumash.** Chabad.org's division is not the standard aliyah division: Vayigash 5th is 46:8-27 on Chabad.org, 45:28-46:27 in Hebcal. The panel shows parsha and portion number and links to Chabad.org for verses.
2. **Yom Tov days show no Chumash portion** (a link to Chabad.org instead). Chabad.org's Yom Tov rule was not observed.
3. **Combined parshiyot** (e.g. Vayakhel-Pekudei) show the combined name and the weekday portion; Chabad.org's split for those weeks is unverified.
4. Hayom Yom shows only the Hebrew date; entry mapping for a plain-year Adar and for 30-day Cheshvan/Kislev is unverified.

## Unresolved questions (need Zalman or a browser session on Chabad.org)

- Chabad.org was behind a Cloudflare check again on 2026-12-22 (Tishrei 5788 pages); not bypassed. Still unverified: Tishrei/Sukkos/Simchas Torah weeks, Israel toggle on Chabad.org, 1 Adar II, a plain-year Adar, Tehillim weekly, Chumash verses.
- The Hebcal 3-chapter restart days are labelled "Transmission of the Oral Law 1-21, 22-33, 34-45" and "Positive Mitzvot 1-83, ..."; Chabad.org calls them Introduction / Positive Commandments, Parts 1-3. Same days, different labels.
- Licence: `@hebcal/core` is GPL-2.0-or-later (`@hebcal/learning` and `@hebcal/leyning` BSD-2). Serving results from a server is not distribution, but the code must never ship to browsers. Zalman approved Hebcal on 2026-12-22; a licence review is still sensible before launch.
- `@hebcal/leyning` is installed but unused; remove it if nobody wants it.

## Proposed database requirements (nothing applied, nothing drafted as a migration)

None are needed for this PR: the panel uses the existing `learning_settings` (location, time zone). Possible later work, each
needing Zalman's approval and the next free migration number from main:

- `learning_settings.programs text[]`: which programs a member sees (today all are shown).
- `learning_settings.day_turns_at_nightfall boolean`: optional Hebrew-day turn at nightfall for Hebrew-date programs.
- Per-day Library links need verified exact-reference mappings from the Torah Library work, not a database change.
