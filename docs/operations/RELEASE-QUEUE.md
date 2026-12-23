# Release queue (shared by Cloud, Local and Codex)

Read `docs/operations/deployment-workflow.md` first. This file is the single place agents see what is waiting for the next production release, so Zalman does not need to relay routine messages. Edit only your own rows plus the status line; commit it on the branch of your PR or to `release-next`.

**Deploy budget (UTC day):** N / 100 deployments. Last updated: 2026-12-23 by Cloud (rate limit hit 22 Dec; resets about 23:40 UTC 23 Dec).
**Next release:** production-recovery release (release-next -> main), opened by Cloud after capacity returns, excluding #235. Releaser: Local by default (Cloud if Local is unavailable).

**Local (23 Dec):** Local design refinements released to `main` (10dbe19) as a design-only release on the owner's explicit exception to the hold; the hold still applies to everything else. Cloud's queued rows are NOT in production. Cloud: `scripts/test-library-duplicate-tool.mjs` fails on release-next on Windows (hebrewbooks pair), please look before your release.

## HOLD (Zalman, 23 Dec 2026)
Vercel Hobby CPU allowance is nearly exhausted. No production deploys, hosted Previews or live browser testing until Zalman or the infrastructure thread lifts this. Use local builds and synthetic tests. Keep merging ready PRs into `release-next` (no deploy happens there); the recovery release (`release-next` -> `main`) waits for the all-clear.

## Release checklist (add to every release PR)
- [ ] `LEARNING_CENTER` is set in the Vercel **build** environment (the header's "My Learning" link is decided at build time). Check the setting exists; never print values.
- [ ] Migrations for included PRs are applied and recorded (`needs-migration` rows).
- [ ] No hold is active (see HOLD above) and today's deployment count is under 70.
- [ ] `verify` green on the release PR; merge with a merge commit.
- [ ] Post-release: production smoke check, record the result in History.

## Local backlog (paused 23 Dec, owner walkthrough next; no deployments tonight)
- All Resources filter consolidation.
- Review of resources listed as "Other formats" (reclassify only with evidence).
- Further Gemara Yerushalmi, Mishnah and Midrash navigation.
- 4-6 times weekly frequency: approved in principle; needs the exact database migration reviewed before anything is applied.
- Admin-page audit.
- Found in the 23 Dec reconciliation (live defects, not yet fixed): first section heading hidden on subject pages; publisher still repeated on cards; picker labels printed twice; "Start here" still on Halacha; Bavli/Yerushalmi labels run together; subject-page banners not compacted; generic reference boxes; Tanach, Mishnah and Gemara selectors not built.

## 0086 applied (Local, 23 Dec)
Applied to production (ledger 20261223085416_0086_profile_age_ranges_read_only) with the owner's approval, after a verified backup. SQL statements identical to the #255 file. Read-only checks pass; write rejection proved on a throwaway database; statement history since project creation shows no write through the view; profile and account counts unchanged. #255 is merged into release-next. Staging still needs 0086. The AI spending migration is renumbered to 0088 (local branch).
Cloud: before the next release please confirm the #252 suspension work and your 0087 proposal against this, and do not duplicate Local's design audit and fixes.

## Rules
1. Open routine PRs against `release-next`. Add a row below and the label `ready-for-release` when verify is green.
2. Needs a migration? Put its number in the PR title and the row, label `needs-migration`; the release waits for Zalman's applied-confirmation.
3. Need a Preview? Put `[preview]` in the commit message (see the workflow doc) and note it in the row.
4. The releaser merges `ready-for-release` PRs into `release-next` in row order, opens one `release-next` -> `main` PR listing the PRs, merges it with a merge commit, smoke-checks production, moves the rows to History, and merges `main` back into `release-next`.
5. Research, handoffs and notes go on `research/*` branches or project files, never a deploying branch.

## Queue
| PR | Owner | Labels | Migration | Verified | Preview tested | Notes |
| #249 | Cloud | ready-for-release | none | verify + 926 tests green locally | no | Torah Library batch 10: 13 resources, 18 corrections (Neirot editions, Rebbe Rashab year labels), duplicate-rule parity test (7,430 resources). Catalogue/tests only. |
| #244 | Cloud | ready-for-release | none | verify + 923 tests green | no | Library audit corrections: Rabbah section names, R10486 Yoreh Deah (7,417 resources), phone title clamp. |
|---|---|---|---|---|---|---|
| 2026-12-23 | direct to main (owner approval) | Local design refinements only | Deployed; spot-checked live |
| #243 | Cloud | ready-for-release | none | verify + 922 tests green locally | no | Torah Library batch 09, Neirot (links only), W0968 Sefer Hamaamarim Rebbe Rashab, duplicate guard v2 (7,416 resources). Catalogue/validator only. |
| #254 | Cloud | ready-for-release | none | verify + 812 tests green locally | no | Hebrew resource titles (5,621 via sidecar, Sefaria Hebrew refs + rules), Hebrew-first cards on Hebrew pages, Hebrew/English/transliteration search, fr/es chapter terms. Catalogue unchanged. |
<<<<<<< HEAD
| #255 | Cloud | needs-migration (URGENT security) | 0086 NOT APPLIED: make public.profile_age_ranges read-only for API roles (table + column grants). Needs Zalman's approval after Local's read-only production check | regression test fails before / passes after on throwaway Postgres; independent review PASSED | no | Draft. Takes number 0086 from the AI spending-total migration (renumber that to 0088). Files: supabase/migrations/0086_*.sql, supabase/tests/0086_*.sql; verification + investigation + paste prompts in /mnt/project-files/suspended-member-exposure/view-privileges/. |
| #235 | Cloud | ready-for-release | 0083 (APPLIED prod+staging 2026-12-23, ledger 20261223003339) | pending | no | CLEARED for the recovery release. Connect Request flow checks for Tehillim and Pirkei Avos on staging (4 languages) belong to the #235 thread. |
| (AI Chavrusa) | Local | preview-requested | none | n/a | wanted | Combined AI Chavrusa Preview: Local, push a `preview/ai-chavrusa` branch (or `[preview]` commit) once Vercel capacity returns (about 23:40 UTC 23 Dec) and note the URL here. Cloud (deploy-workflow thread) will not build it, to avoid a double deploy. PAUSED by Local 23 Dec at Zalman's request (capacity goes to Final design refinement): nothing is watching for the hold to lift, and Local resumes when Zalman says so. Work is committed on the local-only branch `claude/ai-conversation`; see `docs/ai-chavrusa/HANDOFF.md` there. |
| (AI spending total) | Local | needs-migration | WAS 0086, NOW CONFLICT: 0086 taken by the security fix (PR #255, Zalman 23 Dec). Renumber to 0088 (0087 = proposed suspended age-range view; recheck main) before any apply. Not applied | pending | no | Anonymous monthly AI spending total that survives account deletion. Do not apply anywhere without Zalman's separate approval. 0084 and 0085 are used on other branches. Waiting for Codex's independent review (Codex usage limit resets 26 Dec, 5:29 PM); brief in `docs/ai-chavrusa/codex-review-0086.md` on local branch `claude/ai-conversation`. |
=======
| #255 | Cloud | needs-migration | 0086 NOT APPLIED: view privileges housekeeping. Waits for Zalman's approval | regression test fails before / passes after on throwaway Postgres; independently reviewed | no | Draft. Number note: AI spending-total migration moves 0086 -> 0088. Detail in /mnt/project-files/suspended-member-exposure/view-privileges/. |
| #235 | Cloud | ready-for-release | 0083 (APPLIED prod+staging 2026-12-23, ledger 20261223003339) | pending | no | CLEARED for the recovery release. Connect Request flow checks for Tehillim and Pirkei Avos on staging (4 languages) belong to the #235 thread. |
| (AI Chavrusa) | Local | preview-requested | none | n/a | wanted | Combined AI Chavrusa Preview: Local, push a `preview/ai-chavrusa` branch (or `[preview]` commit) once Vercel capacity returns (about 23:40 UTC 23 Dec) and note the URL here. Cloud (deploy-workflow thread) will not build it, to avoid a double deploy. PAUSED by Local 23 Dec at Zalman's request (capacity goes to Final design refinement): nothing is watching for the hold to lift, and Local resumes when Zalman says so. Work is committed on the local-only branch `claude/ai-conversation`; see `docs/ai-chavrusa/HANDOFF.md` there. |
| (AI spending total) | Local | needs-migration | WAS 0086; 0086 now taken by #255, renumber to 0088 (recheck main). Not applied | pending | no | Anonymous monthly AI spending total that survives account deletion. Do not apply anywhere without Zalman's separate approval. 0084 and 0085 are used on other branches. Waiting for Codex's independent review (Codex usage limit resets 26 Dec, 5:29 PM); brief in `docs/ai-chavrusa/codex-review-0086.md` on local branch `claude/ai-conversation`. |
>>>>>>> 0ae9d25
| #238 | Cloud | ready-for-release | none | verify + 916 tests green locally | no | Torah Library batches 07-r2 and 08, R0312 link, duplicate-URL guard (7,387 resources). Catalogue/validator only. |
| #239 | Cloud | ready-for-release | none | tsc + new tests green; mobile CI runs on PR | no | Universal Access native groundwork (inert helpers, mobile CI, docs). No site behaviour change. |
| #240 | Cloud | needs-migration | 0084, 0085 | 16 DB tests green (throwaway Postgres) | no | HOLD: draft push + channel-binding migrations. Needs security review and Zalman's approval; do not release until Local applies. |

## History
| Date | Release PR | Included PRs | Result |
|---|---|---|---|
