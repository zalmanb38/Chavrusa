# Automated visual audit (`npm run audit:visual`)

Captures the site as a browser sees it, so an independent reviewer (ChatGPT, Codex, a human) can judge visual quality and usability **without anyone taking screenshots by hand**.
It produces evidence. It never decides that a page "looks good": passing automated checks proves only that pages load, controls respond and no automated rule fired.

Everything runs locally against a **production build** of the current checkout and a **fake Supabase** with fictional, deterministic data (`fixtures.mjs`). No Vercel, no real Supabase, no external hosts (all non-localhost requests are blocked), no real member data.

## Run it

```
npm run audit:visual                       # full baseline (builds the app, starts the fake backend, ~20 min)
npm run audit:visual -- --changed          # incremental: pages affected by files changed since origin/release-next + regression guard
npm run audit:visual -- --pages BRW-,REQ-LIST --flows BROWSE   # chosen page-ID prefixes / flow-ID prefixes
npm run audit:visual -- --baseline <earlier package folder>   # adds before/after-this-run diffs for every identical screenshot ID
```

Needs Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`, or `PLAYWRIGHT_PATH=/path/to/playwright/index.js`) and optionally `axe-core` (`AXE_PATH` or `npm i -D axe-core`; without it the accessibility rules are skipped and the package says so).
Output: `audit-output/<label>/` (git-ignored) and `audit-output/<label>.zip`.

## Options
```
--mode full|incremental     default full (incremental when --pages/--changed given)
--changed [--since <ref>]   select pages from git diff (default ref origin/release-next); see CHANGE_MAP in pages.mjs
--pages <id,id>             page IDs or prefixes (PUB-, BRW-, REQ-, MATCH-, PRF-, LRN-, LIB-, ADM-, ONB-, SUSP-)
--flows <id,id>             interaction flow ID prefixes (default all)
--baseline <dir>            previous package folder (needs its manifest.json) for run-to-run comparisons
--label <name> --out <dir> --zip-out <file> --no-zip
--base-url <url>            use an already-running server instead of building; with a non-local URL the package is labelled "preview"
--evidence local|preview|production   label written into every manifest row and the START-HERE banner
--reuse-build               skip `next build` when the commit and working tree are unchanged
--port 3210 --fake-port 54321 --png --skip-axe
```
Hosted (`--base-url https://…`) runs only work if that deployment is wired to a backend that accepts the synthetic session cookie; otherwise use them only for public pages (`--pages PUB-,LIB-`). Never point a run at production with signed-in states.

## What is captured
- `pages.mjs`: ~60 pages across public, onboarding (incomplete profile), Browse (Suggested/List/Map/filtered), Requests, match/scheduling, profile, notifications, My Learning/Shelf/Settings/Your data, suspended-member gate, Torah Library (home, search, subjects, works with reference selector, resources/filters, directory), Admin.
- Matrix: every page at en/light at desktop 1440×900 and mobile 390×844. "Key" pages also he/fr/es (desktop+mobile), dark (en, he), tablet portrait 820×1180, tablet landscape 1180×820, mobile landscape 844×390.
- `flows.mjs`: interaction flows with before/after screenshots and recorded checks (menus, theme, language, views, filters, dialogs, Connect, requests, scheduling, library reference navigation and filters, search with/without results, profile save, error/loading/empty states, access control).
- Fixed settings for comparable runs: viewport sizes, scale 1, reduced motion, animations disabled, clock fixed to 2026-12-23T15:00Z, America/New_York, same fixtures.

## Package contents
`START-HERE.html` (filterable thumbnail index, interaction before/after tables, flags), `screenshots/`, `thumbs/`, `interactions/`, `comparisons/`, `manifest.json` (ID, route, viewport, locale, theme, user state, evidence level, commit SHA, metrics, flags, axe), `interactions.json`, `reports/` (accessibility, browser errors, interaction results), `KNOWN-LIMITATIONS.md`, `REGISTER.md` (copied from `/mnt/project-files/master-audit/REGISTER.md`, or `--register <file>` / `REGISTER_PATH`).

IDs are stable: `<PAGE>.<locale>.<theme>.<viewport>` (e.g. `LIB-WORK-BAVLI-DAF.he.dark.mobile`) and `INT-<FLOW>.<NN>-<step>-before|after`. Reviewers should quote them, and findings map to REGISTER.md item numbers.

## Adding coverage
Add a row to `PAGES` (ID, path, user state, `key`), or a flow to `FLOWS`. Keep IDs stable; never rename them, or run-to-run comparison breaks. Add the source-path pattern to `CHANGE_MAP` so incremental mode picks it up.

## Evidence rules
`local` = this harness. `preview` = a hosted preview. `production` = chavrusalink.com. A package never upgrades its own label. Interaction "pass" means the control responded and the recorded check held, on a backend that does not persist writes.
