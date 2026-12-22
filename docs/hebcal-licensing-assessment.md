# Hebcal licensing assessment (Today's Learning, PR #186)

Prepared by Claude for Zalman. This is an engineering assessment, not legal advice. It does not replace the licensing review that stays a production-release requirement.

## Status (round 4, 22 Dec 2026): no Hebcal code, package or dependency remains

Chavrusa has its own calendar provider, `src/lib/today-learning/own/`, and it is the default (`provider.ts`, id `own`). **`@hebcal/*` is not in `package.json`, not in `package-lock.json`, not installed, and not imported anywhere** (`scripts/test-hebcal-boundary.mjs` fails if any of that changes). While Hebcal was still installed, `scripts/test-own-provider.mjs` showed **0 differences between the own provider and Hebcal on every day from 29 Apr 1984 to 31 Dec 2200, in Israel and the diaspora (158,278 day-and-place pairs), on every field of the schedule**. That result is now frozen: SHA-256 hashes per year and place of each day's canonical schedule (`scripts/fixtures/own-provider-frozen-from-hebcal.json`, hashes only, no Hebcal code or data), checked on every `npm test`, so accuracy is protected without the packages. Other checks that never needed Hebcal: Hebrew date, year, weekday and month lengths against `Intl` for every day; Hebrew numerals 1 to 999; each Torah-reading cycle reads Bereshis to Ha'azinu once and in order; Devarim on Shabbos Chazon; Nitzavim before Rosh Hashana; Bamidbar before Shavuos; and the 16 Chabad.org golden days (including 9 and 10 Dec 2026, read by Local).

What the own provider is made of:

| Part | Origin |
|---|---|
| Hebrew date arithmetic (`hebrew-calendar.ts`) | written here from the fixed rules of the calendar (mean molad, the four postponements, Cheshvan and Kislev lengths); validated against `Intl` |
| Weekly parsha and Yom Tov (`torah-reading.ts`) | written here. The cycle layout and festival skipping are code. **Which pairs are joined is now computed, not tabled:** from the published anchors in Maimonides, Hilchos Tefillah 13:2 (Bamidbar before Shavuos, Va'etchanan after Tisha B'Av, Nitzavim before Rosh Hashana, Tzav before Pesach in a plain year) plus the fact that a leap year does not join Vayakhel-Pekudei, the code finds the set of joins that makes the count fit and keeps the anchors. Only the choice among several fitting sets (a customary preference order) was settled by comparing with Hebcal's output; the old 28-entry table copied from observation is gone. Verified by the frozen hashes for every year 5744 to 5961 |
| Names (`names.ts`) | written here; the Ashkenazi spellings match what the page showed before, and what Chabad.org uses |
| Hebrew numerals (`numerals.ts`) | written here |
| Study cycles (`cycles.ts`, `learning-data.ts`) | adapted from `@hebcal/learning` 6.13.2, **BSD-2-Clause**, with its notice kept at the top of `learning-data.ts`; the date layer is our own. Daf Yomi is the public-domain `daf.el` algorithm. `scripts/vendor-learning-data.mjs` records how the data file was produced |

What is left for the legal review, now very narrow: (1) the order of preference among alternative join sets (a short list: Matos-Masei, Vayakhel-Pekudei, Tazria-Metzora, Acharei Mos-Kedoshim, Behar-Bechukosai, Chukas-Balak; leap years put Chukas-Balak second) was settled by comparing with Hebcal's output, a fact of the traditional calendar and not code or a data table of Hebcal's; (2) the vendored BSD-2 data, whose notice is kept in `learning-data.ts` and reproduced in `THIRD_PARTY_NOTICES.md` (a test checks both); (3) the unchanged question whether Vercel hosting or developer access matters at all (moot for GPL now that nothing GPL is present). No outreach to Hebcal has been made. This is an engineering position, not legal clearance.

Sections 1 to 8 below record the earlier assessment (when Hebcal was used server-side) and are kept for the history.

## 1. Exact dependencies (from `package-lock.json` and each package's `package.json`)

| Package | Version | Licence | Role |
|---|---|---|---|
| `@hebcal/core` | 6.17.2 | GPL-2.0-or-later | Hebrew dates, parsha, holidays, gematriya |
| `@hebcal/hdate` | 0.23.3 | GPL-2.0-or-later | date core (dependency of core and learning) |
| `@hebcal/noaa` | 0.12.4 | LGPL-2.1 | dependency of core (zmanim, unused by us) |
| `@hebcal/learning` | 6.13.2 | BSD-2-Clause | Daf, Mishnah, Tanya, Rambam, Sefer Hamitzvos, Tehillim cycles; imports the two GPL packages |
| `quick-lru` / `temporal-polyfill` / `temporal-spec` | 8.0.0 / 1.0.9 / 1.0.1 | MIT / MIT / Apache-2.0 | transitive |

Each package ships its own LICENSE file in `node_modules`. Chavrusa Link's `package.json` is `"private": true` and the repository has no LICENSE file. None of the packages is AGPL.

## 2. Server side and Vercel

- Only server code imports `@hebcal/*`: `src/lib/today-learning/schedule.ts` and the server component `TodayLearning.tsx`. No `"use client"` file imports them.
- Checked on the final build: a search of `.next/static` (everything sent to browsers) finds no Hebcal code or licence text. Browsers receive only rendered HTML.
- GPL-2.0 and LGPL-2.1 obligations are triggered by distributing (conveying) the software or a work based on it, not by running it and serving its output. Serving pages from our own server, including through Vercel, is generally not distribution, because Vercel runs our code on our behalf. That "generally" is the one point a lawyer should confirm; the licences have no network clause (they are not AGPL).
- Server-side importing alone does not settle every question (section 4).

## 3. Repository and software distribution

Today the repository is private, the dependency is referenced by name (not copied into our source), and nothing is distributed. Distribution would start if Chavrusa Link's source or build were given to anyone outside the owner's control (a contractor receiving the build, a sold or licensed copy, an open-source release, a downloadable or app-store app, an offline bundle).

## 4. Obligations that could affect Chavrusa Link's proprietary code

If the combined work were distributed, GPL-2.0-or-later would require the whole combined work (our code that links Hebcal) to be offered under GPL-compatible terms, with source. The risk is therefore about changing how the product is delivered, not about running the website. Other points that "server-side only" does not remove:

1. Any future client-side use (a widget, a mobile app, a PWA that computes dates in the browser) would send GPL code to users. Keep the import boundary; the existing tests and `check:rsc` do not enforce it, so a lint rule could.
2. Giving the source to a third party, open-sourcing, or selling a white-label copy.
3. Copying Hebcal code or data tables into our source (rather than depending on it) makes our files derivative.

## 5. Notices and documentation needed

- While nothing is distributed: none required beyond keeping the packages' own LICENSE files in `node_modules` (installed automatically).
- Before any distribution: a third-party notices file listing the packages, versions, licences and copyright holders as printed in each LICENSE file, plus the licence texts and an offer or provision of corresponding source. Do not draft this until the release decision is made.

## 6. Alternatives if a material concern appears

| Option | Exposure | Cost |
|---|---|---|
| A. Keep Hebcal, server only (current) | Not triggered while nothing is distributed | none |
| B. Built-in `Intl` Hebrew calendar plus our own cycle code | none | several days; re-derive Tanya (year types), Rambam, Sefer Hamitzvos, parsha; the 37 tests pin the target output |
| C. `@hebcal/learning` logic (BSD-2) plus our own date maths | low, but it imports the GPL packages today, so it needs a rewrite of the date layer | 1 to 2 days |
| D. Ask the Hebcal maintainers whether a different licence can be granted for this use | depends on the answer | an email |

## 7. Safeguards added in round 3
A `CalendarProvider` interface (`src/lib/today-learning/provider.ts`) so Hebcal can be replaced in one place, an ESLint rule and `scripts/test-hebcal-boundary.mjs` that block any client-side path to Hebcal, and a test that pins the exact versions and licences. Details and the notices draft are in `docs/third-party-licenses-hebcal.md`. This is an engineering safeguard, not legal clearance.

## 8. Recommendation

Keep A (you favour retaining Hebcal). Before public activation: a licensing review confirming the Vercel point in section 2, and a rule that no Hebcal import may enter client code. The tests in `scripts/test-today-learning.mjs` make a later swap to B safe, because they pin the output to Chabad.org's published values.
