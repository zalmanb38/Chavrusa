# Monitoring, incident response and Vercel Pro settings

Prepared 23 Dec 2026 (workstream D). Nothing here spends money or changes production. Settings marked **dashboard** are applied by Zalman; wording of Vercel's screens changes, so confirm each in the dashboard.

## 1. What already protects the site
- Rollback without a build: Vercel > Deployments > last good Production deployment > Promote / Instant Rollback (works even when the daily deployment limit is hit). Code revert, database rollbacks and release flow: [deployment-workflow.md](./deployment-workflow.md), `docs/operations/rollbacks/`.
- Public pages are built once and shared (PRs #245, #253): a CPU spike from crawlers mostly lands on the CDN, not the function. `npm run verify` fails if they stop being static.
- Activation flags stay OFF until Zalman sets them (welcome email, digest, SMS, AI Chavrusa, account self-delete). Turning a flag off and redeploying is the fastest way to stop an outward-facing misfire.

## 2. Economical Pro configuration (recommendation, not applied)
Pro is $20 per seat per month; usage beyond the included amounts is billed. Hobby pauses at the limit; Pro keeps serving and bills, so the cap is what protects the budget.
1. **Spend Management (dashboard):** turn on, set a hard budget of $50 per month at first (pauses the project at the limit), notifications at 50%, 75% and 100%. Revisit after one full month of real usage. Never raise it without Zalman.
2. **Usage alerts (dashboard):** Active CPU, Fast Origin Transfer, function invocations, image transformations.
3. **Keep one seat.** Each extra team seat is another $20.
4. **Preview protection stays ON** (Vercel Authentication), and previews only from `preview/<topic>` branches (deployment-workflow.md), so previews do not burn CPU.
5. **Firewall:** keep the Amazonbot deny. Add rules only from traffic evidence (Usage > top routes, Firewall > denied and logged requests): a rate limit on `/*/library/*` and deny rules for Bytespider and PetalBot are the likely first two. Bot Protection stays on Log until the log shows nothing legitimate would be blocked.
6. **Region:** keep the function region next to the Supabase project (us-west-1 for staging; confirm production's) so each database call is short, which lowers billed CPU time.
7. **Cron:** two daily crons only (admin-digest, new-member-digest). Do not add more without need.
8. **Do not buy** add-ons (Speed Insights, extra observability, Advanced bot protection) until a measured problem needs them.

## 3. Unnecessary invocations, queries and repeated requests (audit of the code, no production data)
Fixed already: link prefetch of every in-view link (#205, ~23 extra requests per Library scroll); full-site dynamic rendering for public pages (#245/#253); public counts cached 60 s (#188); Browse paged at the database (#192); one session verification per render (#194).
Added with #245 and corrected here: the header numbers are fetched by the browser (`/api/session`). Cost: one small call per full page load for signed-in members only (no auth cookie, no call); refreshed again on tab return after 60 s, on opening Notifications or Requests, after actions that change a count (messages read, request sent, withdrawn, removed), and when the sign-in state changes.
Remaining candidates, in value order (none done; each needs measurement first):
1. Library pages with a query string, subject pages and pathway pages are still rendered per request.
2. `/api/session` runs a profile read plus the needs-count reads; if the Usage page shows it near the top, merge the two reads into one database function.
3. Browse and Suggested read the full candidate set in 1,000-row pages for Map and distance filters; a database-side geo query would replace that.
4. Proxy: `getUser()` runs on every member request (one Auth call); `getClaims()` would avoid the network call but is acceptable in the proxy only, never in server components or API routes (see the security review).

## 4. Monitoring routine (owner-friendly)
Weekly (5 minutes), in this order: Vercel Usage (CPU hours, origin transfer, invocations, top routes) > Firewall (denied vs logged) > Supabase dashboard (database size, API errors, auth rate limits) > Supabase advisors (security and performance) > admin dashboard "Needs you" (reports, pending photos, messages). Record anything unusual in RELEASE-QUEUE.md. Before and after every release: Production smoke list in section 6.
Thresholds that mean "act today": CPU above 75% of the allowance before day 20 of the cycle; a single route above 25% of CPU; denied firewall requests jumping 10x; Supabase API error rate above 1% for an hour; any report awaiting more than 24 hours.

## 5. Incident playbooks
**A. Site down or erroring after a release.** 1) Promote the previous Production deployment (Instant Rollback). 2) Confirm the home page, login and one Library work page load. 3) Open a `hotfix` PR reverting the release merge; do not roll the database back without Zalman. 4) Record time, cause, fix in RELEASE-QUEUE.md.
**B. CPU or transfer spike / bot flood.** 1) Usage > top routes and Firewall logs: find the user agent or path. 2) Add a Firewall deny or rate-limit rule for that agent (Zalman, dashboard). 3) If one route is the cause, check whether it is a public page that should be shared. 4) Do not disable authentication or suspension checks to save CPU.
**C. Wrong member data visible, or a suspected security problem.** 1) Stop: set the affected feature's flag off or promote the last good deployment. 2) Tell Zalman immediately with the exact URL and what was visible (no screenshots of member data in public places). 3) Preserve evidence (deployment id, time, request path). 4) Fix on a branch, independent review, then hotfix. Database changes only with Zalman's explicit approval.
**D. Email, SMS or notification misfire.** 1) Set the activation flag off in Vercel and redeploy (or promote the previous deployment). 2) Check provider dashboards (Resend, Twilio) for what was sent. 3) Tell Zalman; prepare a correction message only for him to approve.
**E. Database incident.** 1) Supabase dashboard: status and logs. 2) Restore per [backup-and-restore.md](./backup-and-restore.md) and [restore-reconciliation.md](./restore-reconciliation.md). 3) Never run corrective SQL in production without Zalman's explicit approval.
**F. Vercel daily deployment limit.** Skipped and unbuilt commits do not count; Instant Rollback still works. Use the consolidated release flow; see the status check in deployment-workflow.md section 5.

## 6. Production smoke list after a deploy (few requests, no load)
`curl -I` on: `/en/about` (no Set-Cookie, `s-maxage` present), `/en/library` (public `s-maxage=3600`), `/en/library/<a missing id>` (no public header), `/en/profile` (redirects to login, `no-store`), `/robots.txt` (bots listed), `/api/session` (`no-store`, signedIn false). One signed-in browser check by Local: header, Requests badge, suspension screen with a test account.
