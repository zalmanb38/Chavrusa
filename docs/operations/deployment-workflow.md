# Deployment workflow (Vercel Hobby limit: 100 deployments per day)

Approved by Zalman 23 Dec 2026. Applies to Cloud, Local and Codex. Coordinate through `docs/operations/RELEASE-QUEUE.md`, not through Zalman.

## Why
On 22 Dec 2026 the project recorded 147 deployments (99 Preview, 48 Production) and Vercel rate-limited it ("retry in 24 hours"). Every push built a Preview and every merge built Production.

## 0. No deployment at all for working branches (`vercel.json` `git.deploymentEnabled`)
Added 23 Dec 2026 after pushes to `claude/*` still produced rate-limited Vercel attempts: the daily limit is checked when a deployment is created, which is before the ignored-build script can run, so a script alone cannot stop the attempt or prove it is not counted. `git.deploymentEnabled` is set to `false` for `claude/*`, `codex/*`, `research/*`, `docs/*`, `notes/*`, `codex-review/*` and `release-next`, so Vercel creates no deployment for them. `main` (Production) and `preview/*` branches are unaffected. Vercel reads `vercel.json` from the pushed commit, so a branch needs a base that contains this file. Unverified on Vercel until capacity returns: check that a new `claude/*` push shows no Vercel status and no deployment record.

## 1. Skipped builds (`scripts/vercel-ignore-build.sh`, wired in `vercel.json` as `ignoreCommand`)
A skipped build does not count toward the limit. The script fails open: if it cannot decide, it builds.
- Branches `research/*`, `docs/*`, `notes/*`, `codex-review/*` never build a Preview.
- A Preview commit containing `[skip deploy]` or `[skip ci]` does not build.
- If every changed file is under `docs/`, `supabase/`, `.github/`, or is a `*.md` file, the build is skipped (Production and Preview). Anything else, including `src/`, `public/`, `messages/`, `scripts/`, `package*.json`, config, builds.
- Production (`main`) builds are never skipped by commit tags, only by the path rule.

## 2. Previews on request only
By default a push builds **no** Preview. `npm run verify` and `npm test` still run on every PR in GitHub Actions.
**To request a Preview:** push the commit you want to see to a branch named `preview/<topic>`, e.g. `git push origin HEAD:refs/heads/preview/<topic>`, and note it in RELEASE-QUEUE.md. (`claude/*` branches no longer build Previews even with `[preview]`, because Vercel is told not to create deployments for them. `[preview]` still works on other branches that are not disabled.) Request one only for visual, auth, RLS, mobile or integration checks, and for Zalman's final review. Previews use the `chavrusa-preview` Supabase project (docs/environments.md).

## 3. Consolidated production releases
- Routine PRs target the branch **`release-next`** (not `main`). Set the PR base explicitly; GitHub's default stays `main`.
- A release is one PR `release-next` -> `main`, merged with a **merge commit** (not squash) so individual commits stay for bisecting. Default cadence: at most 3 releases a day, or when Zalman or Local says "release". One merge to `main` = one Production build.
- After a release, `main` is merged back into `release-next` so they stay equal.
- **Hotfix:** a PR labelled `hotfix` straight to `main`, then merge `main` into `release-next` immediately. Hotfixes ignore the cadence but still count toward the daily limit.
- The existing standing release policy is unchanged: what needs Zalman's approval (migrations, auth/RLS, privacy, external comms) still does. This only changes the merge target and timing.

## 4. Rollback (unchanged, still free)
- Fastest: Vercel dashboard > Deployments > the last good Production deployment > Promote / Instant Rollback. This does not build, so it is not limited by the daily cap.
- Code: `git revert -m 1 <release merge commit>` on `main` through a `hotfix` PR (one build).
- Database: `docs/operations/rollbacks/` (needs Zalman's approval, as before).
- A skipped build never moves the production alias.

## 5. Limit status check
`gh api "repos/zalmanb38/Chavrusa/deployments?per_page=100" --jq '[.[]|select(.created_at>"<UTC midnight>")]|length'` counts today's deployments. Rate-limited commits show a Vercel status "Deployment rate limited, retry in 24 hours". If today's count is 70 or more, only `hotfix` builds until the next UTC day. After a limit, one redeploy of the latest `main` after the window covers all queued merges.

## 6. Labels
`ready-for-release`, `preview-requested`, `hotfix`, `needs-migration`, `research-no-deploy`. (Codex PRs also keep the `codex` label.)
