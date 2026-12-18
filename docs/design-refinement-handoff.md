# Design and Library refinement: handoff (Final Design Refinement session)

Last updated 2026-12-18. Rules for Library layout: `docs/library-layout-rules.md` (permanent right-to-left ordering of canonical Torah content).

## Released to production, with verification

| Commit | What | Verified |
|---|---|---|
| `ca2ac77` | Permanent RTL ordering (`TORAH_ORDER_DIR`), browse card spacing, AI Chavrusa page masthead (flag still off), dark Perek chips, admin text 12px | `test-library-order.mjs` (10), full suite 649 tests / 598 pass / 0 fail / 51 skipped, learning e2e 87/87, data-rights 174/174, header check en/he/fr/es, live Playwright order check at 1440/820/390 |
| `9addb91` | Rambam hierarchies live: Moreh Nevuchim (Chelek Alef/Beis/Gimmel, Perek 1-76/1-48/1-54), Sefer HaMitzvos (14 Shorashim, 248 Aseh, 365 Lo Sa'aseh), Pirush HaMishnayos (63 Masechtos by Seder, Perek level). Owner approved names 2026-12-18 | proposals test, hierarchy test, exact links checked locally and on production |
| `63890af` | Sefer page: compact Perek picker, collapsible Parshiyos / Meforshim / Targumim / Additional Learning, one sign-in-to-save | 265 library + component tests, no overflow en/fr/es/he at 1440/820/390 |

| (next) | Meforshim in the owner's editorial order (Chumash: Rashi, Ibn Ezra, Ramban, Rashbam; Mishnayos: Bartenura, Rambam, Tosafot Yom Tov; Bavli: Rashi, Tosafot; Yerushalmi: Penei Moshe, Korban HaEdah, Mareh HaPanim; Mishneh Torah: Hasagos HaRa'avad, Maggid Mishneh, Kesef Mishneh, Lechem Mishneh; Ben Yehoyada classical), data in `src/content/library/commentary-order.json`; resource card collections flow RTL | `test-library-commentary-order.mjs`, `test-library-order.mjs` |

Editorial order still for review: Halacha (work and Chelek specific), Chassidus, grouping of supercommentaries, translations and modern editions.

## Skipped tests (51), and what runs them
- 27 `test-library.mjs`: need the private catalogue projection (`src/content/library/private/projection.json`, owned by Dot).
- 23 `test-notification-claims-sql.mjs`: need a local PostgreSQL install and `RUN_PG_TESTS=1`.
- 1 `test-message-browser.mjs`: needs `MESSAGE_PLAYWRIGHT` and local Chromium.

## Outstanding roadmap requirement
- **Today's Learning**: not built, nothing in the code or copy. Remains an open Master Roadmap requirement; do not drop it.

## Remaining Library and site improvements (preserved for the next cycle; none started)
- Editorial ordering: Halacha (work- and Chelek-specific), Chassidus (author- and Sefer-specific), grouping of supercommentaries, translations and modern editions (the lists are in `commentary-order.json`).
- Compact filters panel (format, language, edition, active filters shown); compact Daf and Amud selectors (approved); standardized subject section navigation; compact dropdowns for Parsha and long reference lists.
- Reference-specific Meforshim where verified mappings exist, without implying exact coverage where unavailable.
- Resource counts that mislead, and ambiguous resource titles, corrected without deleting resources.
- Grouping alternate editions and language versions; simplifying single-resource Sefer pages and duplicate breadcrumbs.
- Mishnah-level exact links for Pirush HaMishnayos (needs a gap-aware structure).
- Mobile Browse filter overflow (needs a signed-in view with member data), crowded signed-in navigation, Requests layout, Learning Center overview duplication, recurring seder form, profile form organization, page titles.
- **Today's Learning** (open Master Roadmap requirement, not built).

## Signed-in production testing (owned by this session)
Migrations 0070-0072 and 0074 are applied. No test-account flag exists in production, and no public profile link exists. Owner chose Option A (2026-12-18): two synthetic accounts, Looking off, notifications off; Test B turns Looking on only for the shortest time needed to receive Test A's request, then off again, even if the test fails. Waits for CCC and Dot to confirm the weekly digest test and the cleanup of its temporary settings. No real members contacted; no deletes; no digest run.

## Deferred to the next refinement cycle (owner-approved 2026-12-18; also for the Master Roadmap)
1. **Individual Chavrusa page redesign.** Compact Royal navy-and-gold member header (name, photo, subjects, learning preferences together); remove redundant subject lines and empty space; distinct sections for Sessions, Weekly Seder, Messages and contact details; two columns on desktop, stacked on mobile. The banner photograph (fabricated Hebrew) is already removed; the page now has a clean background. Never use imagery containing fabricated Hebrew or Torah text; photography must be authentic.
2. **Requests page.** More prominence for established Chavrusas; better card spacing, subject presentation and hierarchy; activity indicators from real data ("1 new message", "Session awaiting your response", "Upcoming session"); replace the "Open" label with "Open Chavrusa".
3. **In-app notification system (core requirement).** Discreet navigation bell with unread count and actionable updates for messages, requests, session proposals, counterproposals and confirmations; each links to its action; independent of optional email/SMS; no fabricated counts, duplicates or pop-ups. First assess the existing unread-message and pending-action functionality.
4. Date-and-time field ignoring typed input in the test browser: change only if reproduced in a normal browser.
5. After a session or seder action the page refreshes in about 3 seconds; buttons now stay disabled until it does. A faster optimistic update is optional.

## Notification foundation and production test cleanup (2026-12-18)
- An unread-message indicator already exists: the Requests link in the main navigation shows "1 unread message" (accessible label) when the other member has written. It is the starting point for the in-app notification bell; assess how it is computed and cleared before adding anything new.
- Controlled production testing used two synthetic accounts. Both were deleted by the owner through the existing Admin dashboard. Read-only verification afterwards: no remaining auth users, requests, sessions or messages for them; two new deleted-account ledger entries (16:33 UTC); 11 auth users and 11 profiles remain (9 not on the owner's alias pattern, 2 on it). Public self-delete and the retention purge were not touched.
- Not verified on production: contact-email prefill on first setup, the new confirmation-message text, the welcome email rendered at mobile width, the country-based first-visit language for Israel and France, and the Perek-level link behaviour in the other languages.
