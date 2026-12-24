# Consolidated launch release plan (release-next -> main)

Target: Thursday 24 Dec 2026 (Friday contingency). Owner: the audit thread (release owner); Cloud deploy-workflow thread prepared this plan. A deploy still needs Zalman's explicit release go, Vercel is already on Pro (confirmed 24 Dec), so the Hobby limits no longer constrain this release; the explicit release go is the remaining gate. Aligned with LAUNCH-SPRINT-01 (zalmanb38/chavrusa-coordination Issue #6).

State when written (24 Dec 04:00 UTC): `release-next` is 89 commits / 196 files ahead of `main`. Open PRs against release-next: #278 admin logins without profile, #263 mobile safe areas/back button, #240 DRAFT migrations 0084/0085 (needs-migration, not releasable until approved and applied).

## Before opening the release PR
1. Freeze: announce in RELEASE-QUEUE.md (no new merges into `release-next` except fixes found in verification).
2. Known red `scripts/test-library-duplicate-tool.mjs` fixed (Windows path in the test; `fileURLToPath`). Re-run on the final head.
3. Migrations: list every migration included; each must be applied and recorded in production (0083 and 0086 done; confirm 0084/0085/0087/0088 are NOT required by included code, or hold the PRs that need them). Code that needs an unapplied migration must not ship.
4. Build env: `LEARNING_CENTER=1` is set for Production (Zalman, 24 Dec; it was previously empty/disabled and Preview-only). The flag is read at build time, so the release build must be a fresh build, not a promote of an older deployment. Other activation flags stay OFF unless Zalman set them.
5. Local gate: `npm ci && npm test && npm run verify` on the release-next head, plus the `scripts/browser-*` synthetic checks that run locally (no hosted browser load).

## Release
6. Open PR `release-next` -> `main`, list included PRs by number, merge-commit merge once `verify` is green and Zalman has given the release go.
7. Exactly one Production deployment should result. Confirm via `gh api repos/zalmanb38/Chavrusa/commits/main/status` and the deployments list.

## Verify (hosted, minimal)
- Production deployment status success; homepage, /en/browse, /he/library, /en/login return 200 (one request each, no crawling).
- Skipped-build behavior: a docs-only push to `main` or a `claude/*` push creates no deployment record.
- A `preview/<topic>` push builds once (only if Zalman wants Preview evidence).
- Deployment count for the day stays below 70; keep daily deployment limit and 30-day Active CPU allowance as separate checks.
- Learning Center: signed-out `/en/learning` redirects to sign-in (no content leak); with Zalman's own account (or a staging synthetic account on a requested Preview) confirm the header shows "My Learning", `/en/learning` opens, and the Privacy page shows the learning-data link. If "My Learning" is missing, the build did not see `LEARNING_CENTER=1`: redeploy without build cache.
- Smoke check signed-in flows only with synthetic staging accounts, never real members.

## Hotfix and rollback
- Hotfix: PR labelled `hotfix` straight to `main`, then merge `main` back into `release-next`.
- Rollback: Vercel dashboard > last good Production deployment > Instant Rollback (no build). Code revert: `git revert -m 1 <release merge>` via a hotfix PR. Database rollbacks in `docs/operations/rollbacks/` need Zalman's approval.

## After
- Record the release in RELEASE-QUEUE.md History; merge `main` back into `release-next`; post included improvements in the project chat.
