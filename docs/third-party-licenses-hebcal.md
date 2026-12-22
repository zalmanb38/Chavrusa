# Third-party licensing record: Hebcal and its dependencies

Since round 4 (22 Dec 2026) no Hebcal package is a dependency of any kind (see docs/hebcal-licensing-assessment.md); the packages below are the historical record of what was used and compared against. The one remaining shipped item is the BSD-2-Clause data and cycle logic adapted from `@hebcal/learning`, whose notice is kept in `src/lib/today-learning/own/learning-data.ts` (copyright (c) 2026, hebcal). Draft for the day a licensing decision or any distribution makes it necessary. Not legal advice and not final clearance. Qualified legal review (including Vercel hosting and third-party developer access) remains a production-release requirement. No outreach to Hebcal or anyone else has been made.

## Packages (locked versions; a test fails if any version or licence changes)

| Package | Version | Licence | Copyright holder / author in `package.json` | Source |
|---|---|---|---|---|
| `@hebcal/core` | 6.17.2 | GPL-2.0-or-later | Michael J. Radwin | github.com/hebcal/hebcal-es6 |
| `@hebcal/hdate` | 0.23.3 | GPL-2.0-or-later | Michael J. Radwin | github.com/hebcal/hdate-js |
| `@hebcal/noaa` | 0.12.4 | LGPL-2.1 | Michael J. Radwin | github.com/hebcal/noaa |
| `@hebcal/learning` | 6.13.2 | BSD-2-Clause | "Copyright (c) 2026, hebcal" | github.com/hebcal/hebcal-learning |
| `quick-lru` | 8.0.0 | MIT | (see its LICENSE) | npm |
| `temporal-polyfill` | 1.0.9 | MIT | (see its LICENSE) | npm |
| `temporal-spec` | 1.0.1 | Apache-2.0 | (see its LICENSE) | npm |

The GPL and LGPL LICENSE files shipped in the packages are the unmodified licence texts without a named copyright line; the holder above is taken from each package's `author` field. Before any distribution, read each package's own LICENSE and repository for the exact notice to reproduce.

## What would be needed if the software were ever distributed
1. A notices file listing each package, version, licence and holder, with the licence texts.
2. The corresponding source for the GPL/LGPL parts and for any work that combines with them under the GPL (this is the obligation that reaches our own code).
3. For LGPL (`@hebcal/noaa`): the ability for a recipient to replace the library.
Nothing is distributed today, so none of this is produced yet.

## Replacement options investigated (npm metadata only, no code evaluated)
| Option | Licence | What it gives | Gap |
|---|---|---|---|
| Built-in `Intl` Hebrew calendar (`calendar: "hebrew"`) | none (platform) | Hebrew date, month names, leap years (already used in `scheduled-mail-calendar.ts`) | Dates only; parsha, holidays, Tanya, Rambam, Sefer Hamitzvos, Daf, Mishnah, Tehillim must be our own code and tables |
| `jewish-date` 2.0.29 | MIT | Hebrew date conversion, no dependencies | Same gap as above |
| `@hebcal/leyning` 10.1.1 | BSD-2-Clause | Torah reading data | Depends on `@hebcal/core` and `@hebcal/hdate` (GPL), so it is no way out |
| `@hebcal/learning` 6.13.2 | BSD-2-Clause | The cycles we use | Imports `@hebcal/core` and `@hebcal/hdate` (GPL) |
| `kosher-zmanim` 0.10.0 | LGPL-2.1-only | Zmanim | Not a learning calendar |
| `hebcal` 2.3.2 (old package) | GPL-3.0+ | n/a | Stricter than what we use |

Conclusion: no off-the-shelf permissive library covers these programs. The realistic replacement is our own provider behind `CalendarProvider` (see `src/lib/today-learning/provider.ts`), using `Intl` for dates and tables we verify ourselves; the 39 tests in `scripts/test-today-learning.mjs` are the acceptance suite. Estimate: several days plus a Chabad.org verification pass. Asking the Hebcal maintainer about a different licence is the other option; it needs Zalman's approval before anyone writes to them.

## Safeguards now in the repository
- `src/lib/today-learning/provider.ts`: the `CalendarProvider` interface every page uses; `hebcal-provider.ts` is the only implementation.
- ESLint `no-restricted-imports` blocks `@hebcal/*` everywhere except `schedule.ts` and `hebcal-provider.ts` (verified by planting a client import: the rule fails it).
- `scripts/test-hebcal-boundary.mjs` (part of `npm test`): only the two allowed files import Hebcal; no `"use client"` file reaches Hebcal through any chain of imports; no client file imports the provider modules; the installed versions and licences equal the table above.
- The build was checked: no Hebcal code in `.next/static`.
