# Chavrusa Link design and development standards

Permanent, reusable rules for every new page, feature, Sefer and resource. Short on purpose: if a rule is not here, copy
the nearest shipped page (My Learning, Torah Library, Browse) and keep it consistent. Related: `AGENTS.md` (copy approval),
`AI_COLLABORATION.md` (ownership, approvals), `docs/library-layout-rules.md` (Torah ordering). Last updated 2026-12-22.

## 1. Visual tokens (Royal: pearl, navy, gold)

Use the CSS variables in `src/app/[locale]/globals.css`; never hard-code a colour that already has a token.

| Role | Token | Use |
|---|---|---|
| Ground / card | `--background`, `--card` | pearl page, white (dark: slate) cards |
| Heading, primary action | `--heading` / `--primary` (navy `#0e2445`) | titles, navy pill buttons |
| Gold | `--brass`, `--brass-deep` (`#7a5713` text), `--brass-tint` | rules, numerals, labels, hover wash. **Never a fill behind body copy** |
| Link / state | `--color-accent` (`#1c4b8f`) | links, focus rings |
| Done | `--sage` | only for "done" |
| Alert | clay (`--color-accent-2-*`) | alerts only, one per screen |

Type: Source Serif 4 for headings and Torah names, Frank Ruhl Libre for Hebrew. Fonts are self-hosted in `public/fonts`;
never use `next/font/google`. Body 15-16px; small labels no smaller than 12px.

## 2. Patterns

- **Cards:** `.royal-card` (16px radius, gold top rule). One idea per card. No nested cards.
- **Section headings:** `h2.tl-rule` (serif, gold rule trailing); `royal-rule` ornament for hero dividers only.
- **Columns:** `.tl-cols` > `.tl-col` (equal columns, hairline divider, stacked on mobile).
- **Clickable rows:** the **whole row is the link** (`.tl-row`: min-height 44px, `rounded-[10px]`, gold-tint hover, a chevron as a hint, flipped in RTL with `rtl:-scale-x-100`). No separate "Open" button. External rows use `target="_blank" rel="noopener noreferrer"` and an `sr-only` "opens in a new tab" suffix.
- **Compact headers:** one band, title plus at most one line of intro (hidden on phones). No second hero image on a page; no photograph with Hebrew or Torah text (generated images get fabricated Hebrew).
- **Density:** prefer compact rows and collapsible lists over long pages (Sefer pages show at most 20 resources per list, then "Show more"). Do not remove textures or photography to gain space.
- **Marketing/signed-out pages state only what is true:** no invented listings, no controls the product lacks, counts are members ("verified learners").
- Buttons are pills; touch targets at least 44px.

## 3. Terminology and copy

- Say **chavrusa** (capital **Chavrusa** in English; lowercase noun in fr/es). Never "study partner". Say "good fit", not "match".
- Subjects: local name plus Hebrew everywhere, Browse cards included (owner, 22 December). Library banners: back links at the upper start corner, title English left and Hebrew right with a divider (`BannerTitle`), Save at the upper end; Parshiyos open by default. Library section headings: centred on the gold divider, interface language only (`SectionRule`); no heading that repeats the section bar; no visible "Complete text" label. Sefer cards stay bilingual. Member cards: small photo beside the name, facts across the full width, spoken and text language labelled separately, blank answers left out. Torah sources and Sefarim use established transliteration (Bereishis, Likkutei Sichos).
- Hebrew addresses the reader in the plural (הוסיפו, בחרו); buttons use noun forms. Spanish: tú / ustedes, never vosotros. French apostrophes are straight `'`. Translations must not promise more than the English.
- **Copy approval (AGENTS.md):** any user-facing text change needs Zalman's approval of the exact before/after wording in every locale before it ships. Layout and non-text code do not.
- Library terminology (owner-approved 2026-12-22): English "Main Text", Hebrew גוף הספר; מפרשים (Commentaries), שיעורים (Shiurim), מקורות נוספים (Additional Resources), מהדורות (Editions). See `docs/library-standards.md` section 5.
- Library wording lives in `src/content/library/draft-copy.json` until approved in all four locales, then moves to `messages/*.json`.

## 4. Four languages, RTL, dark mode, accessibility

Every user-facing change must work in **en, he, fr, es** (`npm test` includes `test-i18n-parity.mjs`: same keys in all four).

- Use logical properties (`ms-`, `me-`, `ps-`, `pe-`, `border-inline-start`); no `left/right` for layout.
- Hebrew is fully RTL. Directional icons flip with `rtl:-scale-x-100`.
- **Canonical Torah order** (subjects, Sefarim, Chumashim, Sedarim, Perakim, Dafim, Parshiyos) always reads right to left in every language via `TORAH_ORDER_DIR` (`docs/library-layout-rules.md`). Everything else follows the page direction.
- Dark mode: both `:root[data-theme="dark"]` and the `prefers-color-scheme` block need matching rules for any new hard-coded colour; prefer tokens so none is needed. Gold on dark uses `#e8cd8a`.
- Accessibility: contrast AA, visible focus ring, labels on icon-only controls, keyboard order equals visual order, nothing conveyed by colour alone, `lang="he"` on Hebrew inside other locales, respect reduced motion.
- Verify visually at 1440, 820 and 390 px, light and dark, in English and Hebrew at minimum (fr/es when text length matters). No horizontal overflow.

## 5. Development and release

- Next.js here is not the one you know: read the relevant guide in `node_modules/next/dist/docs/` first.
- Targeted changes; no unrelated refactors or new dependencies. Match existing components before creating new ones.
- Run `npm run verify` and the relevant `scripts/test-*.mjs` before a PR. Add a focused test for new logic (data tests live beside the Library tests).
- Migrations: numbered in `supabase/migrations`; check `main` and open PRs for the next free number and put it in the PR title. Agents never apply migrations to production; Zalman's local Claude Code does, from a plain-text prompt. Merging does not apply a migration.
- Never log or commit secrets or member data; no real members in tests; notification and email delivery stays behind its activation flag until Zalman enables it.
- Standing release policy: routine UI, design, catalogue, wording-approved and bug-fix work may be merged and deployed with proportionate checks and a brief production smoke check. Migrations, auth/RLS/privacy changes, destructive data operations, external communications, payments and owner holds need Zalman's separate approval.
- Keep `/mnt/project-files/handoff/CHATGPT-HANDOFF.md` current for significant shipped work, labelled proposed / built / tested / merged / live / applied, with PR numbers.

## 6. Link-only policy for Torah resources

Chavrusa Link **links to** Torah texts and learning sites; it does not copy, embed, mirror or re-host them (no text, audio, video, images or PDFs from other sites; no scraping into our database).

- Link to the exact page when the reference is verified; otherwise to the work's landing page. Never guess a deep link; unverified links are not published.
- Name the host honestly (Sefaria, Chabad.org, HebrewBooks, ...). A confirmed partnership is labelled as such; ordinary external resources are not presented as endorsements or partners.
- Respect each site's terms and licence; record licence notes beside the data. Calendar and schedule logic is our own code (no third-party calendar library at run time).
- Only authentic photography; a generated image must never show Hebrew or Torah text.

## 7. Checklist: adding a Sefer or resource

1. **Identify** the work: canonical English transliteration, Hebrew name, subject/section, author, period. Reuse an existing entry if the work exists; add alternate editions or languages to it rather than duplicating.
2. **Add data** in `src/content/library/` (`catalogue.json`; structure in `structures.json`; roles, commentary order, languages in their files). Do not hand-edit generated or `proposed-*` files without the matching approval file (`structure-approvals.json`, `language-approvals.json`).
3. **Hierarchy:** give the Sefer its units (Perek, Daf, Siman, Hilchos...) with the verified structure; new canonical lists use `TORAH_ORDER_DIR`.
4. **Resources:** each has host, format, language, edition and an exact URL checked in a browser (HTTP 200 and the right content). Add no resource without a verified link. Set its role (main text, Meforshim, Targum, additional learning) and order per `commentary-order.json`.
5. **Names and wording:** new labels or descriptions go through copy approval (section 3) in four languages.
6. **Check layout:** the Sefer page, its subject page and the Browse view in en and he, 390 and 1440 px, light and dark.
7. **Tests:** run `npm test` (library order, hierarchy, reference links, proposals, i18n parity) and `npm run verify`.
8. **Release:** PR with the catalogue counts before and after; merge and deploy under the standing policy; confirm live counts and open one resource on production.
9. **Handoff:** add a line to the central handoff file.

For a new feature or page, apply sections 1-5 and attach desktop and mobile previews (English and Hebrew RTL, light and dark) to the PR.

## 8. Library methodology (summary; the Library file is authoritative)

Library-specific rules live in `docs/library-layout-rules.md` and the Library standards file maintained by the Library thread
(`docs/library-standards.md`, linked here once merged). Principles every addition must follow:

- **Navigation:** hierarchical reference navigation (Sefer, then Perek/Daf/Siman) for Tanach, Mishnah, Bavli, Yerushalmi, Rambam, Halacha, Midrash, Chassidus, Kabbalah and Mussar. Prefer compact visible structured selectors over generic "enter a reference" text; Hebrew numerals shown, Arabic-number input also accepted; an edition selector wherever more than one verified edition exists. Tefillah stays reachable outside the main subject navigation.
- **All Resources:** one coordinated filter set (subject, Sefer, language, format, teacher, provider, series, reference), no duplicate subject dropdowns or chips; results grouped by Sefer, subject and series, not a flat catalogue. Preserve existing URLs, deep links and filter selections.
- **Classification:** classify from actual content (complete text, partial text, Meforshim, single shiur, structured course); never delete a resource to fix a label. "Other" is a holding state to be audited.
- **Titles:** consistent bilingual titles, a clear language indicator, no repeated publisher names or filler descriptions.
- **Terminology:** English follows the owner-approved Option A; Hebrew uses Sefer-based terminology.
- **Directory:** websites, apps, teachers and programs are separate from individual resources, de-duplicated, link-only, and a prospective collaborator is never labelled a partner until confirmed.
- **Priorities:** missing primary texts and works with zero or few resources first (Gemara, Mishnayos, Chabad Chassidus across the seven Rebbeim).
- **Verification:** every subject and Sefer is checked programmatically plus browser screenshots across distinct layouts; keep a coverage register of what was inspected, corrected and verified.
