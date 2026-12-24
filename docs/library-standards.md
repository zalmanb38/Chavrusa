# Torah Library standards (authoritative for the Library)

Last updated 2026-12-22. General site standards: `docs/STANDARDS.md`. Layout and ordering: `docs/library-layout-rules.md`.
Everything here is enforced by tests where marked; a new Sefer, resource or subject that follows these rules needs no special code.

## 1. Catalogue model
- **Link-only.** Resources are links to publishers; nothing is hosted or embedded. Every URL is individually verified (opens, is the named work, is not a login wall).
- **Work** (a Sefer) has `id` (W####, never reused), Hebrew title, English title, `category` (subject), `scheme` (`bavli` for Gemara amudim, `numeric` for chapter-based, none for list-only). **Resource** has `id` (R#####, never reused), `format`, provider, and `associations` to works.
- IDs only ever append (`scripts/refresh-library-id-ledger.mjs`); a title change of a released work needs a ledger amendment.
- Language is not stored on the catalogue record; it comes from the verified sidecar (`language-approvals.json`) and only from a transcript, audio track, or explicit provider statement. Unknown stays unknown and never matches a named-language filter.

## 2. Format classification (by content, never by guess)
| Format | Meaning | Found under |
|---|---|---|
| text | A readable text | Read |
| audio | Recording(s) | Listen |
| video | Video | Watch |
| media | A lesson series that carries both recordings and video | Listen **and** Watch |
| mixed | A site section with several kinds of material | Other |
| catalogue | An index or category page, not one text | Other |
- Reclassify from what the link actually contains. Never delete a resource to fix a classification. Changing a format after release changes its binding: re-bind in the same PR.
- Filters are a view over the catalogue, not a partition: a media series is in two facets. Test: `test-library-ux03b04bc.mjs`.

## 3. Reference navigation
- Every work with a verified structure gets a visible, compact selector (chips or a collapsible picker), not only a text box. Typed input also works: Arabic numbers and Hebrew numerals (`ב׳ ע״א`, `פרק ג`).
- **Bavli:** daf + amud (a bare daf asks for the amud; never guessed). Perek picker from `bavli-perakim.json` (Sefaria's published chapter structure; first/last amud and contiguity are tested by `test-library-perakim.mjs`). A Perek opens at its first amud.
- **Numeric works:** Perek, then smaller units; sectioned works (Mishneh Torah, Moreh Nevuchim) choose the section first.
- A place outside the verified structure is "out of range"; a place with no verified link shows a derived exact link only if the structure table allows it. Derived links are never stored or counted.
- Adding a structure: put it in `proposed-structures.json`; it goes live only when the owner approves its digest in `structure-approvals.json`.
- Where several verified editions exist, offer an edition selector; never mix editions silently.

## 4. Organization and grouping
- Subjects are ordered canonically (right to left in every language, `TORAH_ORDER_DIR`). Tefillah is supplementary: linked from the Library home but outside the main subject row.
- A Sefer page orders resources Main Text, Meforshim, Targumim, Additional Resources (`role` per association). Meforshim follow `commentary-order.json`. Lists show at most 20 with "Show more"; every resource stays reachable.
- All Resources groups results by subject, then canonical work order, then series; filters (format, subject, language) compose and are all expressed in the URL, so every old link and filter selection keeps working. New filters must keep old query parameters valid.

## 5. Terminology and bilingual rules
- Hebrew-first titles with the English title beneath; language labels say "Taught in" (audio/video) or "Text language" and never imply a Hebrew title means a Hebrew resource.
- Wording changes in any locale need the owner's approval (`AGENTS.md`). Library copy lives in `src/content/library/draft-copy.json`, four locales in parity.
- **Approved terminology (owner, 2026-12-22):** English Option A "Main Text" / Hebrew Sefer-oriented **גוף הספר**; Commentaries = **מפרשים**; Shiurim = **שיעורים**; Additional Resources = **מקורות נוספים** (English heading "Additional Resources"); Editions = **מהדורות**. French "Ressources complémentaires" and Spanish "Recursos adicionales" approved 2026-12-22.

## 6. Accessibility and layout
- Controls are real links/buttons, 44 px targets, visible focus, `aria-current` on the chosen chip, groups labelled. Document order equals the visible order in RTL.
- No horizontal overflow at 320/390/820/1440 px in en, he, fr, es; light and dark.

## 7. Release checklist for any Library change
1. `npm run verify` and `node --test scripts/test-library*.mjs`.
2. Catalogue changes: update pinned counts (`test-library-reference-links`, `release-blockers`, `roles`, `ux03b04bc`) and ID ledger in the same PR.
3. PR states counts before/after; merge, deploy, then open one affected page on `chavrusalink.com` (apex).
4. Add one line to `/mnt/project-files/handoff/CHATGPT-HANDOFF.md`.

## 8. Priorities
Fill works with zero or very few resources first: Gemara, Mishnayos, then Chabad Chassidus across all seven Rebbeim. Authors only from Sefaria index author records.

## 9. Hebrew titles and search (approved 2026-12-22)
- Original English titles never change (ids, addresses, titles, bindings, editions, language labels and counts are untouched). Hebrew titles live in `src/content/library/hebrew-titles.json` (`{ id: { url, he } }`), applied only at the exact reviewed address (`src/lib/library/hebrewtitles.ts`); anything malformed or without Hebrew letters is ignored and the original title is the fallback. Test: `scripts/test-library-hebrew-titles.mjs`.
- Where titles come from: Sefaria's own Hebrew references (authentic `heTitle`/`heRef`) for Sefaria links; deterministic rules for AllDaf/AllMishnah series; short curated reviewed lists. Teacher names, honorifics and program titles are added only from an authoritative source; unresolved ones keep the original title. Never transliterate English into Hebrew letters.
- Conventions: מסכת for a tractate (מסכת נגעים, not משנה נגעים), פרק / סימן / סעיף / משנה / דף ע״א, כרך for volumes, שיעור ג׳ (not #3) when the number is a lesson, מפתח for a traditional index, ספר <name> for a Sefer, פרשת <parsha> versus ספר <book>, אדמו״ר הרש״ב and the established names of the other Rebbeim, אורים ותומים — חלק התומים. Hebrew numerals with geresh/gershayim, including siman ranges (תעב–תפו); Arabic digits stay valid input. Language is stated in a title only when true ("באנגלית") and never implied by a Hebrew title.
- Display: on Hebrew pages the Hebrew title leads and the original English title sits beneath in the small provider line (no taller cards, no repeated publisher). Other locales are unchanged.
- Search: Hebrew titles, original English titles and common transliterations all find the work (`buildIndex(works, resources)` indexes resource titles; `translitKey` folds spellings; exact/prefix/token matches outrank the fallback). Tests: `test-library-translit.mjs`, `test-library-hebrew-titles.mjs`.
- French and Spanish: recognisable transliterated Sefer names stay; structural words are localised: Chapitre/Capítulo, Tome/Tomo, Leçon/Lección, Série/Serie, Commentaire/Comentario, Édition/Edición, Chapitres choisis/Capítulos seleccionados, Daf, Siman/Simán.
- Every new batch proposes Hebrew titles under these rules when resources are added (add them to the sidecar in the same PR).
