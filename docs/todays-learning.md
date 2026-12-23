# Today's Learning

Built as part of the Learning Center (`/learning`, still behind `LEARNING_CENTER=1`). Nothing here changes that flag,
the database, or any production setting.

## Files and ownership

| File | What |
|---|---|
| `src/lib/today-learning/schedule.ts` + `own/` | Calendar engine: Chavrusa's own Hebrew-calendar, parsha, Yom Tov and study-cycle code (no third-party calendar library at run time; Hebcal is no longer a dependency). |
| `src/lib/today-learning/links.ts` | Exact Chabad.org leaf links (Tehillim, Tanya, Daf Yomi, Mishnah Yomi) from the Library's verified table; pure, no guessing. |
| `src/lib/today-learning/zone.ts` | Which civil date is "today" for a member without a saved time zone. |
| `src/components/learning/TodayLearning.tsx` | The panel (server component). |
| `src/components/learning/TodayZone.tsx` | Only when no time zone is saved: passes the browser's date once as `?d=` (display only) and offers "Save this time zone?"; saves only on the member's click, through the existing settings API. |
| `src/app/[locale]/(member)/learning/page.tsx` | Mounts the panel above "Continue learning" (one query added, nothing else touched). |
| `src/components/learning/LearningHeader.tsx` | Banner made about 26% shorter on desktop (181 to 134 px) and 39% on phone (194 to 119 px). **Shared file, separate commit**, so it can be dropped or rebased if the My Learning visual-refinement work lands first. The intro line is hidden below the `sm` breakpoint. |
| `messages/*.json` → `TodayLearning` | New wording, four languages. Labels reuse `Topics.*` and `Learning.loc*`. |
| `scripts/test-today-learning.mjs` (+ `fixtures/today-learning-tehillim.json`) | 28 tests, run by `npm test`. |

Not touched: Library catalogue, shared Royal styles, `learning-center/*`, settings form. No Assignment and Delivery Register exists in the project files or the repo, and no Codex or Local Learning branch is visible on GitHub (checked 2026-12-22); the only shared file edited is `LearningHeader.tsx`.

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

Hebrew pages write references with Hebrew numerals (Psalms לט–מג, chapter טז–יח, daf ל) and never show a one-number range as a range.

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

## Hebcal: dependency, licence and release requirement

**Update (round 4): Hebcal is gone.** Not used at run time and no longer a dependency of any kind; the own provider matched it on all 158,278 day-and-place pairs from 1984 to 2200 and that result is frozen as hashes. See `docs/hebcal-licensing-assessment.md`. The text below describes the earlier server-side arrangement. Declared in `package.json` (now devDependencies): `@hebcal/core ^6.17.2`, `@hebcal/learning ^6.13.2`. Locked in `package-lock.json`:

| Package | Version | Licence | Why it is there |
|---|---|---|---|
| `@hebcal/core` | 6.17.2 | **GPL-2.0-or-later** | Hebrew dates, parsha (`Sedra`), holidays, Hebrew numerals |
| `@hebcal/hdate` | 0.23.3 | **GPL-2.0-or-later** | dependency of core and learning |
| `@hebcal/learning` | 6.13.2 | BSD-2-Clause | Daf, Mishnah, Tanya, Rambam, Sefer Hamitzvos, Tehillim cycles (imports the two GPL packages) |
| `@hebcal/noaa` | 0.12.4 | **LGPL-2.1** | dependency of core (zmanim; unused by us) |
| `quick-lru` / `temporal-polyfill` / `temporal-spec` | 8.0.0 / 1.0.9 / 1.0.1 | MIT / MIT / Apache-2.0 | transitive |

Repo today: no calendar dependency; `scheduled-mail-calendar.ts` uses only the built-in `Intl` Hebrew calendar (dates only).

**Import boundary.** Only server code imports `@hebcal/*`: `src/lib/today-learning/schedule.ts` and the server component `TodayLearning.tsx` (Hebrew numerals). The page is a server component; nothing in a `"use client"` file imports them (`TodayZone.tsx` is the only client file in this feature and imports nothing from Hebcal). Hebcal's code is never sent to a browser; only the rendered HTML is.

**Distribution implications.** GPLv2 and LGPL attach to *distributing* the software (shipping it to others, bundling it into an app, open-sourcing the combined work). They are not triggered by running it on our server and serving pages (neither is AGPL). So the current deployment (Vercel, server-only, private repository) does not distribute Hebcal. This changes if the project is ever open-sourced, packaged, or delivered to a third party, or if any Hebcal import moves into client code.

| Option | Licence exposure | Correctness risk | Effort |
|---|---|---|---|
| A. Hebcal, server-side only (built) | Not triggered while server-only | Lowest; our 37 tests pin its output to Chabad.org | Done |
| B. Built-in `Intl` Hebrew calendar + own cycle code | None | Medium: cycle tables (Tanya differs by year type, Rambam, Sefer Hamitzvos) must be re-derived | Several days plus verification |
| C. Copy `@hebcal/learning` data (BSD-2) + own date maths | Low | Medium | 1-2 days |

**Round 4 outcome:** option C was built (BSD-2 study cycles adapted, own date arithmetic, parsha and Yom Tov), and Hebcal was then removed entirely (its results are frozen as hashes).

**Production release requirement (kept open):** a licensing review (counsel or Zalman's decision) before the panel is publicly activated. This PR does not activate anything; the Learning Center flag is unchanged.

## Calendar verification matrix

"Chabad.org" = Daily Study page read in a real browser on 2026-12-17 (13 dates, `scripts/test-today-learning.mjs`); "tested" = automated test in this PR.

| Program | Source | Verified against | Status in panel |
|---|---|---|---|
| Chumash (parsha + weekday portion) | Hebcal Sedra, Israel or diaspora | Chabad.org 13 dates incl. Erev Pesach and Shavuos II; Israel vs diaspora 12 and 19 Jun 2027 (tested) | shown for ordinary weeks and Pesach/Shavuos weeks; **no portion** on Yom Tov days, combined parshiyot, Tishrei weeks (Chabad.org link) |
| Tehillim monthly | Hebcal | Chabad.org 13 dates; all 30 days; every month type for 5 and 6 years incl. 29/30-day, Adar I/II; 29-day month always 140-150 (tested) | shown |
| Tehillim weekly | Fixed table | tiling 1-150 only | **gated** |
| Tanya | Hebcal | Chabad.org chapter and part, 13 dates; leap-year Adar II (tested) | shown |
| Rambam 1 chapter | Hebcal | Chabad.org 13 dates; Oaths to Vows boundary (tested) | shown |
| Rambam 3 chapters | Hebcal | Chabad.org 13 dates; two-book days kept in source order; restart 8 Jan 2027 (tested) | shown |
| Sefer Hamitzvos | Hebcal | Chabad.org day number and mitzvos on 13 dates; publisher order, introductions, consecutive repeats, 339-day cycle (tested) | shown |
| Hayom Yom | Hebrew date only | Chabad.org serves the 5703 entry for the same Hebrew day (2026-12-17 report); Adar/30-day-month rules unverified | **gated** |
| Daf Yomi | Hebcal | Sefaria dates; Niddah 73 on 7 Jun 2027, Berachos 2 on 8 Jun 2027 (tested) | shown |
| Mishnah Yomi | Hebcal | one date; two mishnayos (tested) | shown |

The first screenshots I posted showed weekly Tehillim and Hayom Yom because the gating had not been added yet; there is no preview-only override. Since the gating commit they are hidden, in code and in the screenshots.

## Program links

Every assignment row now has the same "Open" link, in this order: (1) an exact Chabad.org leaf from the Library's verified table (`chabad-structures.json`, through `deriveChabadLink`): Tehillim (the first psalm of the day's range), Tanya (Likkutei Amarim, Shaar Hayichud, Iggeres Hateshuvah chapters), Daf Yomi (the daf's first amud), Mishnah Yomi (the chapter, when both mishnayos share one); (2) Hebcal's Sefaria or dafyomi.org link (Daf Yomi: Kinnim, Midos, Shekalim; Mishnah Yomi: Yadayim, Oktzin, Eduyos, Middos and any two-chapter day); (3) otherwise the publisher's dated Daily Study page. Chumash, Rambam and Sefer Hamitzvos use (3): the Library's Chabad.org table has no Rambam or Sefer Hamitzvos per-day leaves (works W0187 and W0188 are not in it), and a Chumash chapter link would be wrong for most days because Chabad.org's daily division differs from the standard one and its verse ranges are not yet verified. The per-group footer links were removed so each row links the same way. The exact reference is always shown as text. No Library resource records are created.

## Round 3 findings
- **Tevet 30 is not a date.** Tevet has 29 days in every Hebrew year (tested for 5700 to 5900), so there is no Tevet 30 assignment to look for. Chabad.org's Hayom Yom book agrees (Tevet has 29 entries).
- **Hayom Yom coverage** (book 5742, counted per month, `scripts/fixtures/hayom-yom-5742-month-entries.json`): 383 date entries. Against the real calendar for 5787 to 5850 the book has no entry only for **30 Cheshvan** and **30 Kislev** (the variable-length months), and a plain (non-leap) year has one Adar where the book has two (Adar I with 30, Adar II with 29). Those three cases need Chabad.org's own rule; Hayom Yom stays gated.
- **Section-specific Chabad.org links:** the only verified address pattern is the dated Daily Study page. I found no recorded, verified address for a single section of it (Chumash, Tehillim, Rambam and so on) and could not open the page to read its section links (Cloudflare). Nothing was guessed; see checklist item 9.
- **Program choices:** see `docs/todays-learning-program-choices.md`. Licensing safeguards: `docs/third-party-licenses-hebcal.md`.

## Reconciliation with ChatGPT's recovered Workstream C package (22 Dec 2026)
Read: `READ-FIRST-RECONCILIATION.md` and the P5 files (`spec.md`, `programs.json`, `tehillim-tables.json`, Sefaria probes). Result:

| Item in the package | Status in this implementation |
|---|---|
| New fixture, Chabad.org 22 Dec 2026 (12 Tevet): Vayechi 3 (Genesis 48:17-22), Tehillim 66-68, Tanya Part I ch. 9, Rambam Shevuot 11 and Edut 5-7, Sefer Hamitzvos day 323 negative 291 | **Matches the engine on every field.** Added as the 14th golden date in `scripts/test-today-learning.mjs`. |
| Chumash verse range Genesis 48:17-22 | One data point. Chabad's division differs elsewhere (Vayigash 5th), so verse ranges stay off until a full week or a fixed table is recorded. |
| Hayom Yom dated page `hayomyom.asp?tdate=MM/DD/YYYY` | Recorded as `chabadHayomYomUrl()` and used as the Hayom Yom row link. Seen for one date; the row stays **gated** (30 Cheshvan, 30 Kislev and ordinary-year Adar unresolved). |
| Daf Yomi 7 Jun (Niddah 73) to 8 Jun 2027 (Berachos 2) | Already implemented and tested; the package confirms the P5 "next cycle unknown" note is stale. |
| Dec 20 and Jun 12 Rambam cross-section order, Jan 8 short Tevet (140-150) and Sefer Hamitzvos introduction, Jun 12 and 19 Israel/Diaspora | Already golden dates. |
| Dec 9-10, Mar 25 (Adar II), Oct 3-5 (festival split) "decisive fixtures" | **Values not in the package** (names only). The engine's own output is below so someone can check it against Chabad.org or the Register; nothing was assumed. |
| Weekly Tehillim: optional separate cycle, confirm divisions | Computed from the fixed table, tiled 1-150, **gated**; no Chabad.org page evidence found. |
| Exact reference text, no silent recycling of yesterday, no guessed links, "unavailable" label | Implemented: the row text is always the exact reference; a missing link falls back to the dated page; a calendar failure shows the "unavailable" message, never another day. |
| Time zone, Israel/Diaspora independent of UI language and IP; DST, short months, Adar II, festivals | Implemented and tested. |
| Nightfall toggle | Not built (the package also defers it); civil date is the learning day, both dates shown. |
| Placement | Today's Learning is the top card of the existing Learning Center overview; no second screen or route; signed-in members only. The package's idea of a public reference view or a homepage card is not built and needs Zalman's decision. |

Engine output for the fixtures whose Chabad.org values are not in the package (diaspora; "no portion shown" means a Yom Tov day). **9 and 10 Dec 2026 were read on Chabad.org by Claude Code Local on 2026-12-22 and match on every field** (`docs/evidence/todays-learning-chabad-check-2026-12-22.md`; now golden rows in `scripts/test-today-learning.mjs`). Chabad.org shows the Daily Study page without signing in only for about the next 30 days, so 25 Mar and 3-5 Oct 2027 need a signed-in browser. Section address pattern seen on two dates: `/dailystudy/{torahreading,tehillim,tanya,hayomyom,rambam}.asp?tdate=D` (Rambam 3: `&rambamChapters=3`); a third date is needed before it replaces the page-level link:

| Date | Hebrew date | Chumash | Tehillim | Tanya | Rambam 1 | Rambam 3 | Sefer Hamitzvos |
|---|---|---|---|---|---|---|---|
| 2026-12-09 | 29 Kislev 5787 | Miketz 4 | 140-144 | Likkutei Amarim 4 | Ritual Slaughter 12 | Inheritances 3-5 | day 310, P248 |
| 2026-12-10 | 30 Kislev 5787 | Miketz 5 | 145-150 | Likkutei Amarim 4 | Ritual Slaughter 13 | Inheritances 6-8 | day 311, P248 |
| 2027-03-25 | 16 Adar II 5787 | Tzav 5 | 79-82 | Likkutei Amarim 37 | First Fruits 1 | Marriage 23-25 | day 77, P212 |
| 2027-10-03 | 2 Tishrei 5788 | no portion shown | 10-17 | Iggeres HaKodesh 20 | Red Heifer 3 | Sales 19-21 | day 269, N253 |
| 2027-10-04 | 3 Tishrei 5788 | Ha'azinu 2 | 18-22 | Iggeres HaKodesh 20 | Red Heifer 4 | Sales 22-24 | day 270, N253 |
| 2027-10-05 | 4 Tishrei 5788 | Ha'azinu 3 | 23-28 | Iggeres HaKodesh 20 | Red Heifer 5 | Sales 25-27 | day 271, N252 |

(Tehillim for 29 and 30 Kislev follows the 30-day rule; in a 29-day Kislev the 29th would read 140-150.)

## Chabad.org checks for Dot and Claude Code Local

Chabad.org's Daily Study page (`https://www.chabad.org/dailystudy/default.asp?tdate=MM/DD/YYYY`) is behind a Cloudflare check for scripted access (blocked again 2026-12-22), so each check needs a person's browser. For each, record: date, what Chabad.org shows, what `scheduleFor` returns (run `node` against `src/lib/today-learning/schedule.ts` or compare with the panel), match yes/no. Programs flip from gated to verified in `PROGRAM_STATUS`.

1. **Chumash, Yom Tov and Tishrei:** Rosh Hashana 1-2 Tishrei 5788 (2-3 Oct 2027), Yom Kippur (11 Oct), Sukkos 15-16, Shemini Atzeres/Simchas Torah 22-23 (23-24 Oct), Pesach 15 Nisan 5787 (22 Apr 2027), Shavuos. What does the Chumash with Rashi section show on those days and on the days between them? Today the panel shows no portion on Yom Tov, and the next regular parsha on weekdays whose Shabbos is a festival.
2. **Chumash verse ranges:** for one full ordinary week and one combined-parsha week (Vayakhel-Pekudei 5787, 30 Adar II-7 Nisan, 12-20 Mar 2027), list the seven verse ranges. If Chabad.org's division is a fixed table by parsha, capture it once so verses can be shown.
3. **Israel:** the Israel setting on Chabad.org (Chumash 12 and 19 Jun 2027; any Yom Tov day that differs, e.g. 22-23 Tishrei 5788).
4. **Tehillim:** days 25 and 26 (Psalm 119 split, e.g. 3-4 Shevat 5787... use the 25th/26th of any month), 1 Adar II 5787 (9 Mar 2027), 30 Adar I (7 Mar 2027); and whether Chabad.org publishes a weekly cycle anywhere (gated until yes).
5. **Hayom Yom:** a plain-year Adar (5788, from 1 Adar, about 28 Feb 2028) and a year with a 30-day Cheshvan or Kislev. Which entry does Chabad.org serve on 30 Cheshvan, 30 Kislev, and on Adar in a plain year? Then Hayom Yom can be un-gated.
6. **Rambam, Sefer Hamitzvos:** the 3-chapter and Sefer Hamitzvos restart on 8 Jan 2027 (already seen); also the 1-chapter cycle wrap (about 20 Oct 2029; next restart date from Chabad.org's schedule PDFs) and the Sefer Hamitzvos days that carry an editions note (days 140, 161, 258, 259).
7. **Daf Yomi cycle 15:** a published start date (this build assumes Berachos 2 on 8 Jun 2027, from Hebcal's continuous cycle; the old source showed no data after Niddah).
9. **Section links:** on one dated Daily Study page, copy the address behind each section's own link or anchor (Chumash, Tehillim, Tanya, Rambam 1 and 3, Sefer Hamitzvos, Hayom Yom) and say whether the pattern holds for another date and for the Israel setting. Only a pattern checked on at least three dates should replace the page-level fallback.
8. **Nightfall:** whether any Chabad.org section turns to the next Hebrew day at sunset when loaded after dark in another time zone.
