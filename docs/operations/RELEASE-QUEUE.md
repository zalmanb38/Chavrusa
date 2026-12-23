# Release queue (shared by Cloud, Local and Codex)

Read `docs/operations/deployment-workflow.md` first. This file is the single place agents see what is waiting for the next production release, so Zalman does not need to relay routine messages. Edit only your own rows plus the status line; commit it on the branch of your PR or to `release-next`.

**Deploy budget (UTC day):** N / 100 deployments. Last updated: 2026-12-23 by Cloud (rate limit hit 22 Dec; resets about 23:40 UTC 23 Dec).
**Next release:** production-recovery release (release-next -> main), opened by Cloud after capacity returns, excluding #235. Releaser: Local by default (Cloud if Local is unavailable).

## HOLD (Zalman, 23 Dec 2026)
Vercel Hobby CPU allowance is nearly exhausted. No production deploys, hosted Previews or live browser testing until Zalman or the infrastructure thread lifts this. Use local builds and synthetic tests. Keep merging ready PRs into `release-next` (no deploy happens there); the recovery release (`release-next` -> `main`) waits for the all-clear.

## Rules
1. Open routine PRs against `release-next`. Add a row below and the label `ready-for-release` when verify is green.
2. Needs a migration? Put its number in the PR title and the row, label `needs-migration`; the release waits for Zalman's applied-confirmation.
3. Need a Preview? Put `[preview]` in the commit message (see the workflow doc) and note it in the row.
4. The releaser merges `ready-for-release` PRs into `release-next` in row order, opens one `release-next` -> `main` PR listing the PRs, merges it with a merge commit, smoke-checks production, moves the rows to History, and merges `main` back into `release-next`.
5. Research, handoffs and notes go on `research/*` branches or project files, never a deploying branch.

## Queue
| PR | Owner | Labels | Migration | Verified | Preview tested | Notes |
|---|---|---|---|---|---|---|
| #235 | Cloud | ready-for-release | 0083 APPLIED (prod ledger 20261223003339, backup 2026-12-22_193146, sha256 4a71294d…3ce4; staging too) | verify green | no | CLEARED by Zalman 23 Dec 00:34Z for the next release. Adds Tehillim + Pirkei Avos (21 subjects) and the beginner starting-subjects panel. 0082 stays reserved/unapplied. Local, in the combined Preview on staging (synthetic accounts): in each of en/he/fr/es (1) open /profile with no subjects or level Beginner: the collapsed 'Not sure where to start?' panel shows six options; tap Tehillim and Pirkei Avos: each adds its subject (✓), existing subjects/level/other fields unchanged; save. (2) Give a second synthetic account Tehillim + Pirkei Avos, send it a Connect Request from an account listing them, ticking both: request is accepted, shows 'Requested subjects', no error. (3) Browse filter lists both subjects; names read Tehillim/תהילים/Tehilim/Tehilim and Pirkei Avos/פרקי אבות/Pirké Avot/Pirkei Avot. (4) Suggested with no subjects shows the 'Not sure where to start?' link. Record result in this row. |
| #235 | Cloud | ready-for-release | 0083 (APPLIED prod+staging 2026-12-23, ledger 20261223003339) | pending | no | CLEARED for the recovery release. Connect Request flow checks for Tehillim and Pirkei Avos on staging (4 languages) belong to the #235 thread. |
| #243 | Cloud | ready-for-release | none | verify + 922 tests green locally | no | Torah Library batch 09, Neirot (links only), W0968 Sefer Hamaamarim Rebbe Rashab, duplicate guard v2 (7,416 resources). Catalogue/validator only. |
| (AI Chavrusa) | Local | preview-requested | none | n/a | wanted | Combined AI Chavrusa Preview: Local, push a `preview/ai-chavrusa` branch (or `[preview]` commit) once Vercel capacity returns (about 23:40 UTC 23 Dec) and note the URL here. Cloud (deploy-workflow thread) will not build it, to avoid a double deploy. |
| (AI spending total) | Local | needs-migration | 0086 RESERVED, not applied | pending | no | Anonymous monthly AI spending total that survives account deletion. Do not apply anywhere without Zalman's separate approval. 0084 and 0085 are used on other branches. |
| #238 | Cloud | ready-for-release | none | verify + 916 tests green locally | no | Torah Library batches 07-r2 and 08, R0312 link, duplicate-URL guard (7,387 resources). Catalogue/validator only. |

## History
| Date | Release PR | Included PRs | Result |
|---|---|---|---|
