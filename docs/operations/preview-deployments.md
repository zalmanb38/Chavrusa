# Older Preview deployments and production credentials

Status 22 Dec 2026. Inventory only: nothing deleted, nothing rotated.

## What is at risk
A Vercel deployment keeps the environment variables it was built with. Until 22 Dec 2026 (afternoon), Preview deployments used the production Supabase project's URL, anon key and service-role key. The three Supabase variables now have separate Preview-only entries pointing at `chavrusa-preview`, but every Preview built before that change can still contain or use the production values.

GitHub records 189 Preview deployments (6 Dec to 22 Dec; 186 built before 18:00 UTC on 22 Dec) and 111 Production deployments. The full list (date, git ref, short sha) is in the project files: `scalability-readiness/preview-deployment-list.txt`. Vercel's own list may differ slightly.

Exposure depends on who can open a Preview URL:
- With Vercel Authentication (Deployment Protection) covering Preview deployments, only signed-in team members can reach them. Risk is then low. Confirm in Project Settings > Deployment Protection that "Vercel Authentication" is on for **All deployments** or at least Preview.
- The anon key is public by design (it ships in the browser bundle), so exposure of it is not the concern. The service-role key is server-side only; it would be reachable only through a bug in that deployment's server code, and only if the deployment is publicly reachable.

## Recommendations (all need Zalman's decision)
1. **Protect first, no cost:** confirm Vercel Authentication covers Previews. Also disable "Git fork protection" exceptions and any Protection Bypass links or shareable links created earlier (Deployment Protection > Protection Bypass / Shareable Links).
2. **Delete old Previews** once protected, newest-safe order: everything built before 22 Dec 18:00 UTC can go, since each branch rebuilds on its next push with the new variables. Do it in the dashboard (Deployments, filter Preview, select, Delete) or `vercel remove`. Keep only deployments someone is actively reviewing. Deleting does not touch production.
3. **Rotate the production service-role key only if** a Preview was ever shared publicly (a link posted outside the team) or Protection was off. If rotated, update Production variables and redeploy production in the same step; this is a separate approval.
4. **Going forward:** keep Preview variables pointing only at `chavrusa-preview`; never set notification, digest, welcome-email or SMS variables for Preview (see `docs/environments.md`).

## What was not verified
The Vercel connector could not read project settings or deployment variables (404), so protection status, shared variables and branch overrides must be confirmed in the dashboard.
