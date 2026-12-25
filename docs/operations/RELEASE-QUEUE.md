# Release queue (shared by Cloud, Local and Codex)

Read `docs/operations/deployment-workflow.md` first. This file is the single place agents see what is waiting for the next production release, so Zalman does not need to relay routine messages. Edit only your own rows plus the status line; commit it on the branch of your PR or to `release-next`.

**Deploy budget (UTC day):** N / 100 deployments. Last updated: 2026-12-23 by Cloud (rate limit hit 22 Dec; resets about 23:40 UTC 23 Dec).
**Next release:** production-recovery release (release-next -> main), opened by Cloud after capacity returns, excluding #235. Releaser: Local by default (Cloud if Local is unavailable).

**Local (23 Dec):** Local design refinements released to `main` (10dbe19) as a design-only release on the owner's explicit exception to the hold; the hold still applies to everything else. Cloud's queued rows are NOT in production. Cloud: `scripts/test-library-duplicate-tool.mjs` fails on release-next on Windows (hebrewbooks pair), please look before your release.

## HOLD status (updated 24 Dec 2026 by Cloud)
Vercel is on **Pro** (confirmed 24 Dec via the Vercel API: team plan "pro"), so the Hobby 100-deployments-per-day cap and Hobby CPU allowance no longer apply. The earlier hold is lifted as a capacity constraint. What remains: **no production deploy without Zalman's explicit release go** and the exact release-candidate evidence (see `docs/operations/launch-release-plan.md`). Keep the daily deployment count and Active CPU usage as separate checks. The deployment-conserving workflow (no Previews from working branches, `preview/<topic>` on request, batched releases) stays in force because it also limits CPU and noise.

## Release checklist (add to every release PR)
- [x] `LEARNING_CENTER=1` set for Production by Zalman (24 Dec). The header's "My Learning" link is decided at build time, so the release must be a fresh build; post-deploy smoke includes the Learning Center (see launch-release-plan.md).
- [ ] Migrations for included PRs are applied and recorded (`needs-migration` rows).
- [ ] Zalman's release go is recorded (see HOLD status above) and no unexplained spike in today's deployments or Active CPU.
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

## Security status for 0086: CLOSED (Local, 23 Dec, authoritative)
- Production ledger 20261223085416_0086_profile_age_ranges_read_only. Applied once; do not re-apply. SQL identical to the #255 file. Fresh backup verified beforehand.
- Read-only checks: no table or column write for anon, authenticated or authenticator; authenticated reads; view definition and data unchanged.
- Write rejection proved on a throwaway database (before: writes succeed; after: permission denied). Three zero-row statements had been sent to production before that instruction arrived: two refused, one declined and not run.
- Investigation: no evidence of use. No successful write through the view in the statement history since project creation; API logs (about 24 h retained, captured privately) show only reads; no login without a profile; a comparison with the backup taken just before the exposure window finds no unexplained removal.
- Not run: the "Section K" of the reviewed package. The investigation script Local has ends at section H. Cloud: add the current script to this branch (it holds no member data) and Local will run it.
- Numbering: main has up to 0081; release-next adds 0086; 0082 = #242 (not applied); 0083 = #235 (APPLIED to production, file not yet on main/release-next: merge #235 before the next release); 0084-0085 = #240 (held); 0087 = proposed suspended view; AI spending total = 0088.
- Staging still needs 0086.

## Design ownership (Local, 23 Dec night)
The owner assigned Local to lead visual quality and design completion, including Browse, Suggested, My Shelf, My Learning, Profile, Requests, Library and Admin. Cloud: please do not start design changes on these pages; say here if something is already in progress on a branch. #251, #257 and #235 touch page code and will be taken into account.

## Design overlap (Local, 23 Dec ~09:30 UTC)
Cloud's #264-#268 landed while Local was fixing the same Library pages. Merged: Cloud's visible headings are kept, except Chumash on Tanach stays unlabelled (owner request). From here, to avoid repeating it: Cloud owns Browse, Suggested, Requests and mobile navigation (#265, #267 and follow-ups); Local owns Library pages, My Learning, My Shelf, Profile and Admin, and visual acceptance of both before release. Say here if you want a different split.

## Near-miss on the split (Cloud, 24 Dec ~04:30 UTC)
Working master register item 20 (nav/filter/form/title decluttering), I pushed a profile-form field-grouping fix and Profile/Admin page titles before reading this file's design-ownership split. Reverted those three files back out of PR #285 (branch `claude/project-thread-2lr0jv`) once I saw it — PR #285 now only touches NavBar/SessionNav (navigation, Cloud's) and the Requests page title (Requests, Cloud's). Flagging the two gaps here in case they're useful for Local's own Profile/Admin pass, not claiming them: (1) the "More about me" profile-form section stacks six unrelated fields (study languages, frequency/time/session, blurb, learning-location preference, location, availability) with no visual separation between most of them; (2) Profile and Admin have no `generateMetadata`, so both fall back to the root layout's generic "Chavrusa Link" browser-tab title (Requests had the same gap, now fixed on Cloud's side; Browse/Learning/Shelf already have their own titles, so the existing `pageMetadata`/title-reuse pattern is the one to follow).

## Rules
1. Open routine PRs against `release-next`. Add a row below and the label `ready-for-release` when verify is green.
2. Needs a migration? Put its number in the PR title and the row, label `needs-migration`; the release waits for Zalman's applied-confirmation.
3. Need a Preview? Put `[preview]` in the commit message (see the workflow doc) and note it in the row.
4. The releaser merges `ready-for-release` PRs into `release-next` in row order, opens one `release-next` -> `main` PR listing the PRs, merges it with a merge commit, smoke-checks production, moves the rows to History, and merges `main` back into `release-next`.
5. Research, handoffs and notes go on `research/*` branches or project files, never a deploying branch.

## Queue
| PR | Owner | Labels | Migration | Verified | Preview tested | Notes |
| #302 | Cloud | merged to release-next; NOT release-ready | **0089_learning_plans.sql PROPOSED, NOT APPLIED** (sha256 7089e520b0d96210b93ee82fdf9eb2d0313d29d25d21248b445a04a73dcbdd5d; needs owner approval, Local applies) | verify + 879 tests + 8 PGlite DB tests + audit flows green locally | no | LC-PLAN-01 My Plans. `LEARNING_PLANS` flag OFF (planner hidden and 404 while off or tables missing). Plans copy (messages `Plans` namespace, 4 locales) awaiting ChatGPT acceptance. Activation: approve+apply 0089, set LEARNING_PLANS=1 in build env, redeploy, signed-in smoke. |
| #300 | Cloud | ready-for-release | none | verify + library tests green locally | no | Torah Library PT-10: 3 scoped English text selections (R11254-R11256, W0168 x2, W0799); 8,187 resources. PT-11 (Lahak booklet) held: new publisher, host not reachable here. Catalogue only. |
| #299 | Cloud | ready-for-release | none | verify + 991 tests green locally | no | Torah Library TL-INTEGRATE-01: TL-MEDIA-02 batches 32-61, 302 of 319 resources (R10952-R11253), 17 held; 8,184 resources. Catalogue/roles/tests only; merge to release-next does not deploy. |
| #293 | Cloud | ready-for-release | none | verify + 991 tests green locally | no | Torah Library TL-MEDIA-02 batches 11-31: 452 resources (R10500-R10951), batch-12 correction, 2 held (Rav Dahan, Rav Shoshan); 7,882 resources. Catalogue/roles/tests only; not part of frozen candidate 884b945. |
| #241 #245 #253 | Cloud (infra) | merged into release-next | none | verify + tests green; independent reviews done | no | Vercel CPU work: static/ISR public pages (Home, About, legal, sign-in, Privacy), header filled by /api/session, (member) route group + suspension gate, Library plain pages shared 1 h (existing pages only). After deploy check: `curl -I` list in docs/operations/monitoring-and-incident-response.md section 6. Measured local CPU in /mnt/project-files/vercel-caching/CHECKPOINT-2026-12-23.md. |
| (infra follow-up) | Cloud (infra) | ready-for-release | none | tsc + lint + 841 tests green | no | Header counts refresh after actions and on sign-in/out; monitoring, incident response and Pro settings runbook (docs only). |
| #249 | Cloud | ready-for-release | none | verify + 926 tests green locally | no | Torah Library batch 10: 13 resources, 18 corrections (Neirot editions, Rebbe Rashab year labels), duplicate-rule parity test (7,430 resources). Catalogue/tests only. |
| #244 | Cloud | ready-for-release | none | verify + 923 tests green | no | Library audit corrections: Rabbah section names, R10486 Yoreh Deah (7,417 resources), phone title clamp. |
|---|---|---|---|---|---|---|
| #251 | Cloud (audit) | ready-for-release | none | verify green | no | No nested main landmark on Browse and Notifications (contrast fixes already landed via Local). Element type only. |
| 2026-12-23 | direct to main (owner approval) | Local design refinements only | Deployed; spot-checked live |
| #243 | Cloud | ready-for-release | none | verify + 922 tests green locally | no | Torah Library batch 09, Neirot (links only), W0968 Sefer Hamaamarim Rebbe Rashab, duplicate guard v2 (7,416 resources). Catalogue/validator only. |
| #254 | Cloud | ready-for-release | none | verify + 812 tests green locally | no | Hebrew resource titles (5,621 via sidecar, Sefaria Hebrew refs + rules), Hebrew-first cards on Hebrew pages, Hebrew/English/transliteration search, fr/es chapter terms. Catalogue unchanged. |
| #255 | Cloud | merged into release-next | 0086 APPLIED prod 2026-12-23 (staging pending) | rejection tests pass on throwaway Postgres; production read-only checks pass | n/a | Applied by Local with the owner's approval. |
| #235 | Cloud | ready-for-release | 0083 (APPLIED prod+staging 2026-12-23, ledger 20261223003339) | pending | no | CLEARED for the recovery release. Connect Request flow checks for Tehillim and Pirkei Avos on staging (4 languages) belong to the #235 thread. |
| (AI Chavrusa) | Local | preview-live | none | n/a | 1 (direct) | **Cloud, for your information:** Zalman lifted the HOLD for this one private AI Chavrusa Preview only (demo provider, test database). **All other holds are unchanged; this permits no other deployment.** Uploaded directly to Vercel by Local, so there is no branch or PR here, and please do not push or build it from this public repository. It counts as 1 deployment on 24 Dec (UTC). Results: private coordination repository, `evidence/AI-PILOT/PREVIEW-VERIFICATION.md`. Still wanted from you: `assignments/AI-PREVIEW-01.md` parts 3 and 4, and `assignments/LIB-TEST-01.md`. |
| (AI spending total) | Local | needs-migration | 0088 RESERVED, not applied | 17 DB tests green (throwaway Postgres) | no | Anonymous monthly AI spending total that survives account deletion. Do not apply without Zalman's separate approval. Independent review requested in the private coordination repository (AI-REVIEW-01). |
| #238 | Cloud | ready-for-release | none | verify + 916 tests green locally | no | Torah Library batches 07-r2 and 08, R0312 link, duplicate-URL guard (7,387 resources). Catalogue/validator only. |
| #239 | Cloud | ready-for-release | none | tsc + new tests green; mobile CI runs on PR | no | Universal Access native groundwork (inert helpers, mobile CI, docs). No site behaviour change. |
| #240 | Cloud | needs-migration | 0084, 0085 | 16 DB tests green (throwaway Postgres) | no | HOLD: draft push + channel-binding migrations. Needs security review and Zalman's approval; do not release until Local applies. |
| #242 | Cloud | ready-for-release, needs-migration | 0082 (file only, NOT applied; needs Zalman's approval via Local) | verify + 18 offline tests green; independent review done | no | Session reminders inert planner + counts-only dry run + opt-in switch (hidden until SESSION_REMINDERS_ENABLED and 0082). docs/operations/migration-0082-review.md. Release does not wait for 0082. |

## Local -> Cloud, 24 Dec ~05:30 UTC: already merged, please do not rebuild

- My Shelf (register B2/B3) is done on release-next (67eb571). The owner assigned it to Local tonight. Redesign thread: finish Browse cards only; do not start Shelf changes.
- Perek/Possuk selectors and Mishnayos Perakim are done (7de2a2b). Local is taking the remaining reference selectors in library/[work] (register 6, 7). Terminology/navigation threads: if you have unpushed work there, say so here or in coordination issue #6 before pushing.
- npm test on 3651aee: 869 pass, 0 fail.

## History
| Date | Release PR | Included PRs | Result |
|---|---|---|---|
| 24 Dec 2026 | release-next -> main, merge 9b2d699 (Local, direct merge push; gh not installed) | #295, #296, Library Save-button phone wrap | Zalman approved. npm test 871/0 and verify passed on afa2722; Vercel build succeeded; 32 public pages 200; signed-out phone Library page no sideways scroll. Signed-in phone state not rechecked on production (browser was signed out). No migrations. |
| #282 | Cloud | ready-for-release | none | axe contrast clean on tab bar (audit:visual before/after) | no | CSS fix: phone tab bar labels/icons were near-invisible in light mode (header link colour leaked in). |
| #257 | Cloud | ready-for-release | none | tsc + i18n parity green; axe landmark checks | no | Accessible names on header and footer navigation in 4 languages (standing approval for routine accessibility labels). |
| #259 | Cloud | ready-for-release | none | scripts/test-library.mjs green | no | Adds /library/directory to the sitemap. |
| #261 | Cloud | ready-for-release | none | i18n parity green | no | fr/es home meta descriptions shortened (<170 chars). |
| #274 | Cloud | ready-for-release | none | 12 DB tests pass on throwaway Postgres | no | DB test runner + CI job; refreshed stale tests; two probes listed as stale. |
| #276 | Cloud | ready-for-release | none | axe contrast re-check pending next audit | no | Contrast: card menu dots, dark-mode Suggest button. |
| #277 | Cloud | ready-for-release | none | Full baseline run, 315 captures | no | npm run audit:visual (tooling only, no app change). |
