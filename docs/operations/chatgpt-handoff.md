# Chavrusa Link: cumulative handoff for ChatGPT

Maintained by the coordinator. No credentials or member data. Newest entries first within each section.
Status words: PROPOSED, BUILT (draft PR), TESTED, MERGED, LIVE (deployed), APPLIED (migration in production).
Last updated: 2026-12-22 (afternoon ET).

## 1. Baseline as of 22 Dec 2026

### Torah Library (catalogue thread)
- LIVE: 7,279 resources across 378 Sefarim. Listen 786, Watch 82.
- LIVE: TL-MEDIA-02 batch 01 and 02 (PRs 195, 196), batch 03 (PR 197, R9856-R10240), batch 04 final (PR 203, R10241-R10348).
- LIVE: language batch (PR 198): 257 audio/video resources with verified language (English 206, Yiddish 51); LANG-11 with batch 04 adds 67 (52 English, 10 Hebrew, 4 Yiddish, 1 Russian). Languages come only from publisher tags, transcripts, captions or explicit statements, never from titles or site interface.
- DECISION MADE: do NOT integrate B31 R5900-R5907. They duplicate live R7957-R7965. Map: torah-library-expansion/fast-06-audit/B31-equivalence-map.json.
- HELD: 215 batch 03 items, ~95 batch 03 languages (not verified by listening), 20 Apple Podcasts show-description languages, 17 Yerushalmi "menu says English" values.
- CAVEAT: Mosdos Boston Yerushalmi folders (17): playback individually confirmed only for Niddah; other 16 rest on Local's publisher-level evidence (Google Drive not reachable from cloud). Spot-check in a normal browser recommended.
- OPEN: 124 works still have no audio/video (was 149 before batch 04). Next free: R10349, order 87109, work IDs from W0968. Detail: handoff/torah-library-section.md. 746 tests passed on the last batch.
- (older note) 149 works originally had no audio/video. Brief for Local: torah-library-expansion/media/local-brief-no-media/. Local owns the browser research; do not duplicate.
- ID maps: torah-library-expansion/media/integration/.

### Database migrations
- APPLIED in production: 0075 (confirmed-session agreement, by Local 22 Dec), 0077 (notification_events, by Local 22 Dec). Earlier: 0054-0074 applied.
- PROPOSED/IN PROGRESS: 0076 (Today's Learning program choices, PR 186, not applied, needs Zalman approval), 0078 (reserved for AI Chavrusa policy fix, scalability-readiness/migration-0078-proposed/, not applied), 0079 (weekly seder agreement, approved by Zalman 22 Dec, paste prompt given to Zalman for Local; confirm applied before assuming).
- Rule: check main, open PRs and the production ledger for the next free number before any migration; no migration applied without Zalman's approval.

### Security / sessions
- LIVE: PR 191 (confirmed sessions change only by agreement; independent review passed).
- LIVE: PR 202 site code (Cancel button for confirmed sessions, either member, one confirmation, in-app notice to the other; en/he/fr/es approved). Independent review passed. Weekly-seder rules (both members for agreed-time changes) take effect only after 0079 is applied.
- LIVE: PR 193 (study history page crash fix for weekly seder members).

### Notification Center V2
- LIVE: bell, /notifications (PRs 185, 189), Recent activity + Mark all as read (PR 201). Table notification_events verified in production (RLS on, one read-own policy, no member writes, no cron). Declines stay silent.
- PROPOSED: 30-day cleanup (connection-02/retention-cleanup-proposal.md), needs separate approval. No email/SMS delivery added.

### Today's Learning (PR 186, DRAFT, not merged)
- BUILT/TESTED: own calendar engine replaces Hebcal at run time; matches Hebcal on 158,278 day/place pairs 1984-2200; 716 tests pass. Combined My Learning page visually checked (desktop, mobile, Hebrew RTL).
- BLOCKERS: Hebcal licensing counsel review (two points: dev-only GPL packages installed for build/tests; derived year-type table of combined parshiyot); Chabad.org browser checks by Local. Local verified Dec 9-10 fixtures (incl. 30 Kislev Tehillim) but the evidence file docs/evidence/todays-learning-chabad-check-2026-12-22.md is not findable; needs Local to push it. Weekly Tehillim, Hayom Yom, combined parsha/Yom Tov/Tishrei Chumash stay gated. Tevet always has 29 days.
- Migration 0076 unapplied.

### AI Learning Chavrusa (Zalman's top priority with My Learning Center)
- LIVE (flag OFF): PR 169, 175 foundation; PR 200 (seder preparation and chazarah modes, demo mode, 4 KB request cap; wording approved en/he/fr/es); PR 204 (From My Shelf picker and /ai-chavrusa?work=&ref=&mode= deep links; wording approved).
- NEXT: Today's Learning link into the AI screen after PR 186 merges; private pilot review pack. Pilot needs Zalman's member ID and a Vercel Preview with demo variables (docs/ai-chavrusa/setup-guide.md).
- Public AI off; no API spend, migration or paid service without approval. Integrations desk research (Chabad.org no AI chatbot found; JEMai, Sefaria open API) in docs/ai-chavrusa/integrations.md; nothing contacted.

### Scalability / Vercel
- LIVE: PRs 188, 192, 194, 205 (stops link prefetch; likely main cause of ~434K invocations). Browse paging 24 + Show more.
- Vercel Hobby usage: Fluid Active CPU 3h16m of 4h (22 Dec). No Pro upgrade yet. Hosted load testing suspended. Firewall rules to start in log mode (scalability-readiness/firewall-and-staging-plan.md).
- DECISION MADE: defer major Library caching/URL redesign. Public-page caching is not a quick safe change (Library view state lives in the query string).
- Staging = chavrusa-preview (free), 0054-0074 applied, 25,000 fictional members retained. Zalman separated Production/Preview Supabase variables; isolation check on a protected Preview is pending his browser check. Older Previews may hold production credentials: secure via Vercel Authentication and delete old Previews (his action).
- Cost projections (Pro, one seat): about $20.50 at 100 members to about $26 at 25,000 (stress case $39). Verify at vercel.com/pricing.

## 2. Decisions awaiting Zalman or ChatGPT
- Approve migration 0076 (when Today's Learning is otherwise ready); apply 0079 via Local; later 0078.
- Counsel answer on the two Hebcal points.
- 30-day notification cleanup approval.
- Apply Vercel firewall logging rules; check Usage this evening.
- Hand Local: Chabad.org checklist (todays-learning/chabadorg-handoff-for-local.md) and the 149 no-media works brief.

## 3. Standing rules
- Standing release policy (22 Dec): routine changes may be merged and deployed with proportionate checks; migrations, auth/RLS/privacy changes, destructive ops, notification delivery activation and payments need Zalman's separate approval.
- Keep public AI, new email/SMS delivery and weekly digest flags OFF unless he approves.

## 4. Changelog
- 2026-12-22: initial consolidated handoff created.

## 5. Update 22 Dec, 18:25 UTC (from threads)

### AI Chavrusa (flag OFF, no API spend, nothing applied beyond 0065)
- MERGED, dormant (feature 404s): PR 169 base build; 175 modes/levels/scope; 178 learning screen UI + $20 hard ceiling; 179 dark-mode fix, owner-only allow-list (AI_CHAVRUSA_ALLOWED_MEMBER_IDS), 40-case evaluation set; 180 runbook + scoring sheet; 200 seder/chazarah, language/role-aware source ranking, offline demo provider, 4 KB body cap, integrations research (docs/ai-chavrusa/integrations.md); 204 From My Shelf picker + validated deep links /ai-chavrusa?work=&ref=&mode= (src/lib/ai-chavrusa/links.ts).
- APPLIED: migration 0065_ai_chavrusa in production (tables with RLS, 0 rows).
- TESTED: 31 AI/i18n tests, verify green, SQL checks and 40-way concurrency check on throwaway Postgres (cap held).
- PROPOSED: Today's Learning link into AI screen (waits on PR 186); partner (multi-turn) mode not started, needs Zalman's decision and wording.
- Needs Zalman: Anthropic Console + Vercel Preview variables, price confirmation (Haiku 5.5 $0.10/$0.50 per MTok from third-party sources only; Anthropic pricing pages unreachable from sandbox), his member ID for owner-only pilot.
- Previews: ai-chavrusa/learning-screen-previews/ (shelf-* newest). Docs: docs/ai-chavrusa/.

### Sessions / security (correction to section 1)
- 0075 APPLIED and production function bodies match the repo.
- 0079 NOT yet in the production ledger (checked 18:23 UTC). TESTED, approved by Zalman, waiting for Local to run the paste prompt (confirmed-session-agreement/apply-prompt-0079.txt). Until then one member can still change a weekly seder alone. No weekly sedarim existed in production at 17:25 UTC.
- DECISION (Zalman 17:29 UTC): the first weekly time also needs both members. Skip, pause and end stay one-sided.
- Cancel button (PR 202) LIVE; not tried signed in on production (reviewer tested signed in locally).
- Previews: confirmed-session-agreement/cancel-previews/, seder-previews/. Reviews: connection-02/security-review-pr202.md and -r2.md. Repo docs: docs/operations/confirmed-session-agreement.md, weekly-seder-agreement-0079.md.
- DISCREPANCIES (low, not started): (1) after 0079 the line "You can skip or move any week" is slightly wrong and needs four-language wording; (2) two 0077 notices imprecise (accepting a suggestion reads as "changed", restoring a moved week reads as "moved"); (3) older bug: session suggestion date picker takes earliest time from server clock (UTC), so members west of UTC cannot pick the next few hours. Fix proposed, no migration or wording.

### Today's Learning (PR 186, draft, head b3e30ad, clean vs main, CI green) - update 18:25 UTC
- TESTED, not merged: top card of My Learning with program selection, day navigation, four languages, Hebrew RTL. Previews: todays-learning/previews-r4/combined-*.png. verify 0 errors; npm test 747 pass, 0 fail.
- TESTED: Hebcal not used at run time; own code in src/lib/today-learning/own/ (BSD-2 notice kept for adapted data). Hebcal dev-only oracle, 0 differences on 158,278 day/place pairs 1984-2200. Legal review open: GPL dev dependencies, derived parsha year-type table (docs/hebcal-licensing-assessment.md).
- PROPOSED: migration 0076_learning_program_choices.sql (table learning_programs, save function, export/delete updates). Needs Zalman approval; app falls back to defaults until then.
- Local verified 9 and 10 Dec fixtures, but its evidence file (docs/evidence/todays-learning-chabad-check-2026-12-22.md) cannot be found: Local must push it. Handoff for remaining checks: todays-learning/chabadorg-handoff-for-local.md.

### Notifications / connections (CL-CONNECTION-02) - update 18:25 UTC
- LIVE: PR 185 (bell and /notifications; 3 independent security rounds + signed-in browser check), 189, 201 (Recent activity + Mark all as read, last 14 days, max 200, fails closed). APPLIED by Local: 0075 (PR 191), 0077 (PR 199). Tested: 660 repo tests; 0077 probe on Postgres 16, rerun by Local on 17.
- POLICY: declines silent. Either member can cancel/skip/end a seder and the other is told; changing an agreed time needs mutual acceptance.
- PROPOSED (needs Zalman): 30-day cleanup via daily pg_cron (connection-02/retention-cleanup-proposal.md; not automatic today); session reminders 24h/1h spec only (4 decisions pending, no delivery); audit items B, D, E (experience-items-B-D-E.md) not built.
- CORRECTION: the /profile/history weekly-seder crash is already fixed and LIVE (PR 193).

- 2026-12-22 18:31 UTC: LIVE PR 206 (session suggestion date picker now uses the member's own clock; west-of-UTC members can pick the next few hours). Tested in a New York-time browser locally; not tried signed in on production. Discrepancy 3 above is closed.

### Advertising & Referrals (visitor attribution) - update 22 Dec, from Local
- ACCEPTED by Zalman: Minimalist Royal sharing image, LIVE.
- BUILT and TESTED, not merged, OFF: branch claude/visitor-attribution, one commit. Aggregate monthly totals of advertising visits and completed registrations by source. No cookies, no visitor ids, source never stored with a member. Design accepted in principle; all requested refinements are in.
- PROPOSED: migration 0080_visitor_attribution.sql, not applied. Ready for the next approved batch: hash, prompt for Local, read-only check, rollback and smoke tests are in docs/operations/visitor-attribution.md on the branch. Needs nothing from 0076 to 0079. Next free number after it: 0081.
- PRIVACY: finished months only; figures rounded down to fives; a month's registrations are withheld when fewer than 5 came from outside the largest source; no totals leave the database, so subtraction reveals nothing.
- NEEDS ZALMAN, in order: (1) privacy wording in four languages (docs/wording-proposals/visitor-attribution-privacy.md on the branch; fluent reader for he/fr/es); (2) apply 0080 after a verified backup; (3) merge; (4) set ATTRIBUTION_START; (5) email and Google smoke tests.
- Separate from the main website launch, which does not wait for it. Existing advertising URLs and QR codes unchanged. No paid service.
- CORRECTION to sections 1, 2 and 5: 0076 and 0079 are both APPLIED (22 Dec, see migrations-0075-0077-records.md). 0078 stays reserved for the AI Chavrusa policy fix.
- NOTE: scripts/test-hebcal-boundary, test-own-provider and test-today-learning cannot start on Windows (they build a "C:\C:\" path). They pass on Linux.

### Torah Library and My Learning design refinements (CL-LIBRARY-DESIGN-02) - COMPLETE, 22 Dec, from Local
- ACCEPTED by Zalman; assignment closed. No further design changes unless a genuine issue is found.
- LIVE: Library and My Learning refinements (main 3194c72) and print-your-record (main 9fd8fec, Vercel deployment succeeded). No database changes, no features newly activated.
- LIVE, Library: bilingual Rebbe and Seder dividers, compact arch cards, Mitzvos collection, Rambam down to the Halacha, Pirush HaMishnayos Seder > Masechta > Perek > Mishnah, Main Text grouping, resource language filter and labels.
- LIVE, My Learning: compact pages and header, time zone search, Israel/Diaspora and week-start choices, "Print or save as PDF" (Codex's renderer e231c76, reviewed; the print frame now stays until printing ends).
- CHECKED before the last release: build, 750 tests with 0 failures, 87 signed-in checks and a 96-view phone/desktop, light/dark sweep, all on synthetic accounts against the local test database.
- NOT CHECKED: a real phone or printer print dialog, a screen reader, or a signed-in session on the live site.
- DECIDED: partial editions stay individually labelled until reliable metadata supports separate grouping.
- CORRECTION to the sections above: PR 186 (Today's Learning) is MERGED into main (26e6ebd). The three Windows-only test failures noted in the Advertising entry are fixed (9fd8fec).
- Today's Learning refinements were passed by Zalman to its Cloud thread. Seen from here: origin/claude/todays-learning has commits not on main (including combined Parshiyos), and the time zone prompt shows "America/New_York" where Settings shows a readable city name.

### Advertising & Referrals - update 22 Dec (2), from Local. Replaces the "NEEDS ZALMAN" line above
- APPROVED by Zalman: design, privacy wording and admin labels in all four languages. The policy text is in the branch word for word and is published by the merge.
- TESTED: full rehearsal on local copies of the real Supabase services with every migration applied; email sign-up with a real confirmation email passes. It found and fixed a fault in 0080 (Supabase refuses an update without a "where"; visits would not have been counted). The file's hash changed: use only the one in docs/operations/visitor-attribution.md on the branch.
- NEEDS ZALMAN, asked for once: merge; 0080 on staging and then, after a verified backup, in the next production batch. Final activation is a separate approval. Real Google can only be tested on production, because Google sign-in is not set up on staging.
- OPEN QUESTION, must be resolved before any advertising in Europe (EU, UK, Switzerland): whether keeping the advertisement label in the browser for up to 24 hours needs consent first, and whether the Privacy Policy says enough. Needs a professional opinion. No European advertising until answered.

### Minor maintenance (no owner, no deadline, do not interrupt current work)
- Windows only: scripts/test-hebcal-boundary.mjs, test-own-provider.mjs and test-today-learning.mjs stop before running any test, because they take a folder from a file URL's pathname and get "C:\C:\...". Use fileURLToPath from node:url instead. They pass on Linux and CI; the site is not affected.

### Advertising & Referrals - update 22 Dec (3), from Local
- AUTHORIZED by Zalman: (1) merge with attribution off, once CI passes; (2) 0080 on staging with attribution on there only, and testing; (3) after staging passes and a verified backup, 0080 on production in the next batch. Final activation in production is still a separate approval.
- NEEDS CHATGPT: open the pull request from `claude/visitor-attribution` into `main`, titled "Advertising & Referrals: aggregate monthly totals (migration 0080, not applied to production)". CI starts only when it is open. Local merges after CI passes; please do not merge it.
- DONE: 0080 applied to staging (`chavrusa-preview`) and its check is all ok. ATTRIBUTION_START is set in Vercel for Preview, for this branch only. Production has neither.
- WAITING FOR ZALMAN: staging tests need a Vercel sign-in, because Preview is protected.
- Windows test task above: scripts/test-zone-name.mjs (from #209) has the same fault.

### Advertising & Referrals - update 22 Dec (4), from Local. Replaces the "NEEDS" and "WAITING" lines above
- DEFERRED by Zalman until after launch: migration 0080 on production and the staging registration test. Not launch-critical; no further work for now.
- LIVE but OFF: the site code (PR 216) and the approved Privacy Policy wording. Checked 22 Dec: the live attribution addresses answer 404, and production has no attribution tables or functions.
- KEPT for later: the branch, 0080 on staging, the Preview setting, the runbook and the smoke tests.
- REMAINING, in order: (1) staging email sign-up by Zalman; (2) fresh verified backup; (3) 0080 on production and its read-only check; (4) Zalman's final activation approval, then `ATTRIBUTION_START` for Production and a redeploy; (5) smoke tests, including real Google. Details: "Resuming after launch" in docs/operations/visitor-attribution.md.
- STILL OPEN: the European browser-storage question. No European advertising until a professional answers it.

### Migration 0081 (Today's Learning, four more programs) - 22 Dec, from Local
- APPLIED in production before 0080, by Zalman's decision; the two are independent. Ledger 20261222224948, backup 2026-12-22_161824 (verified, 0 differences). All checks passed; advisors show nothing new. Latest verified backup, and the first to include 0081: 2026-12-22_175033.
- PR 217 (the site code for it) is not merged. The migration no longer holds it up.
