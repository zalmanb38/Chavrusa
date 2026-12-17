# Photo moderation and report workflow: review (2026-12-17)

Read from the code on main. Nothing was changed in production or sent to anyone.

## How it works today
- **Photos.** `POST /api/photos` accepts an upload, runs `moderateImage` and sets status `approved` only when the verdict is a confident `clean`; everything else (`unconfigured`, `borderline`, `error`) goes to `pending`. No image-moderation key is set, so today every photo waits for a person in Admin, Photos. Admin is alerted by email when a photo is pending.
- **Reports.** Members file a report from a profile (`reports` table, row policy: reporter only). `/api/admin-notify` emails the admin inbox, re-checking the row so only the reporter can trigger it. Admin, Reports lists them; the daily admin digest counts open ones.
- **Suspension.** Suspended members are hidden from Browse, blocked by the database for connect requests and messages (migration 0050) and by `requireMayInteract` on service-role routes.

## Strengths
Fail-closed photo review; reporter-only alerts; admin action log; suspension enforced in both the database and the API routes.

## Gaps and options
| # | Gap | Cost | Recommendation |
|---|---|---|---|
| 1 | One report could trigger unlimited alert emails by replaying its id. | Free | **Fixed in this branch**: alert only for a report filed in the last 10 minutes. A once-only stamp on the row (new column) would close it fully: proposed in `launch-readiness/implementation-01/proposed-migration-report-alert-and-rate-limit.sql`, not applied. |
| 2 | A member can insert unlimited reports directly through the database policy (inbox/queue flooding). | Free | Proposed trigger limiting to a handful per member per day (same SQL file). |
| 3 | Admin alerts depend on a single forwarded inbox (`info@`); if forwarding fails nothing escalates. | Free | Owner checks the forward monthly; consider a second recipient. |
| 4 | No self-service "delete my account"; deletion is by contact request and the admin. | Free | Decide whether to add a member-facing delete (needs copy approval and a migration-free admin call). Under-18 notice already tells people to contact us. |
| 5 | Rejected-photo files and rejected rows have no retention rule. | Free | Delete rejected files on rejection (already done) and review rows quarterly. |
| 6 | Every upload is a manual review. | Paid | Google Cloud Vision SafeSearch is already coded; enabling needs a key and a budget cap. Free alternative: keep the manual queue while volume is small (about 11 accounts). |
| 7 | No queue-age indicator. | Free | Show oldest pending age in Admin and the daily digest. Small admin-only change, no member copy. |

## Triage reference
See `/mnt/project-files/launch-readiness/owner-runbook.md` for the report triage ladder.
