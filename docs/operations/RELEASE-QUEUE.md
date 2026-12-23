# Release queue (shared by Cloud, Local and Codex)

Read `docs/operations/deployment-workflow.md` first. This file is the single place agents see what is waiting for the next production release, so Zalman does not need to relay routine messages. Edit only your own rows plus the status line; commit it on the branch of your PR or to `release-next`.

**Deploy budget (UTC day):** N / 100 deployments. Last updated: 2026-12-23 by Cloud (rate limit hit 22 Dec; resets about 23:40 UTC 23 Dec).
**Next release:** production-recovery release (release-next -> main), opened by Cloud after capacity returns, excluding #235. Releaser: Local by default (Cloud if Local is unavailable).

## Rules
1. Open routine PRs against `release-next`. Add a row below and the label `ready-for-release` when verify is green.
2. Needs a migration? Put its number in the PR title and the row, label `needs-migration`; the release waits for Zalman's applied-confirmation.
3. Need a Preview? Put `[preview]` in the commit message (see the workflow doc) and note it in the row.
4. The releaser merges `ready-for-release` PRs into `release-next` in row order, opens one `release-next` -> `main` PR listing the PRs, merges it with a merge commit, smoke-checks production, moves the rows to History, and merges `main` back into `release-next`.
5. Research, handoffs and notes go on `research/*` branches or project files, never a deploying branch.

## Queue
| PR | Owner | Labels | Migration | Verified | Preview tested | Notes |
|---|---|---|---|---|---|---|
| #235 | Cloud | needs-migration | 0083 | pending | no | HOLD: do not include in the recovery release until Zalman approves and Local applies 0083. |
| (AI Chavrusa) | Local | preview-requested | none | n/a | wanted | Combined AI Chavrusa Preview: Local, push a `preview/ai-chavrusa` branch (or `[preview]` commit) once Vercel capacity returns (about 23:40 UTC 23 Dec) and note the URL here. Cloud (deploy-workflow thread) will not build it, to avoid a double deploy. |
| #238 | Cloud | ready-for-release | none | verify + 916 tests green locally | no | Torah Library batches 07-r2 and 08, R0312 link, duplicate-URL guard (7,387 resources). Catalogue/validator only. |
| #239 | Cloud | ready-for-release | none | tsc + new tests green; mobile CI runs on PR | no | Universal Access native groundwork (inert helpers, mobile CI, docs). No site behaviour change. |
| #240 | Cloud | needs-migration | 0084, 0085 | 16 DB tests green (throwaway Postgres) | no | HOLD: draft push + channel-binding migrations. Needs security review and Zalman's approval; do not release until Local applies. |

## History
| Date | Release PR | Included PRs | Result |
|---|---|---|---|
