# Weekly new-member digest handoff

## Matching and template data

The weekly cutoff is Sunday at 15:00 UTC. Each edition counts new profiles created in the seven days ending at that cutoff. It freezes the candidate recipient set once. Both people must be named, active, looking, unsuspended, and phone-verified when Browse requires it. Digest sending and edition Browse require recorded age confirmation on both sides. Ordinary Browse retains its existing viewer policy. The recipient also needs a confirmed, usable account address and community email enabled.

Each newcomer contributes once when there is a shared current subject other than “other”, a shared spoken language and a compatible meeting preference (same mode or either person accepts both). A block in either direction excludes the newcomer from both count and subject union. Match or connection status on another subject plays no part.

The render-only interface is `weeklyDigestTemplateData(row, locale)`. Null means the data is unusable. A valid result contains only the recipient's trimmed `profileName` (null means use the approved anonymous greeting), `locale`, `matchingCount`, `subjects[{ id, browsePath }]` and `primaryBrowsePath`. These paths are locale-prefixed. Use them as site-relative destinations without adding the locale again. The existing sender separately holds the transport address and signed unsubscribe details. Do not include those in the template data or logs.

**Edition destinations.** The primary path contains only the locale and Sunday edition date. Subject links add one allowlisted subject. The email button uses the primary path. The signed-out edition route rebuilds an internal return path and goes through existing sign-in. The server obtains the viewer from Auth and alone supplies the current phone policy. It intersects the privately recorded recipient/edition/member/subject pairs with current matching eligibility. An accepted edition claim is required. Links return an empty list when unknown or 21 days past the cutoff, even if scheduling stops. If the provider accepts but the database acknowledgement fails, the link remains empty until that acknowledgement is safely recovered. Ordinary Browse and Suggested keep their existing selection logic. Claude owns any future subject-link rendering and copy.

## Approved calendar and dispatch policy

The digest checks the actual dispatch time for each recipient and retry, immediately before calling the provider. The approved civil model covers every local civil date from UTC−12 through UTC+14 and its incoming Hebrew date for the entire day. Friday and Saturday restrictions apply to both dates. The gate observes Diaspora second days globally, including in Israel. It requires no location, network, or sunset calculation. At polar locations it makes no assertion about local sunset. The civil international date line is the agreed operational boundary; different halachic views exist.

A calendar veto following a claim records no provider acknowledgement. It retains the fingerprint, lease and original retry deadline because a prior attempt might already have reached the provider. A fresh dispatch also checks the edition has not expired. Unknown dates, conversion failures, and any local or incoming date outside 2026–2035 defer.

Using Node 22, the system zoneinfo inventory had 599 names. Quarterly seasonal samples in 2026–2035 (including America/New_York, Asia/Jerusalem, Asia/Kathmandu, Pacific/Chatham and Pacific/Kiritimati) stayed within the envelope. Enumeration includes every intermediate local date regardless of DST or fractional offset. The study is bounded to 2026–2035; other years return unknown. The candidate's decision agreed at all 87,648 hourly instants with a separate calculation using offline Hebcal Core 6.17.1 Diaspora holidays, observed fasts, Chol Hamoed and the specified eves and Purim days. The eve marker for Tisha B'Av is represented by checking the incoming Hebrew date. Hebcal was used for verification only. [Hebcal holiday definitions](https://www.hebcal.com/holidays/)

Run `node scripts/digest-calendar-study.mjs` with Node 22. The simulation examined 3,652 days. Its blocked streaks measure consecutive missed daily probes, before batching or recipient cooldown.

| Fixed UTC probe | Allowed days | Longest blocked streak | Complete Sunday–Saturday weeks without a probe |
|---|---:|---:|---:|
| 00, 06 | 1,334 | 32 | 46 |
| 10, 11 | 859 | 33 | 74 |
| 12, 15, 18, 23 | 1,335 | 32 | 46 |

At 15:00 UTC the Chanukah week of December 6, 2026 permits Sunday through Tuesday. The Passover week starting March 29 permits Sunday only. September 5 through October 6, 2029 blocks every 15:00 probe. At 10:00 and 11:00 UTC, three civil dates may need to clear simultaneously. The approved draft probe is daily at 15:00 UTC. With up to 60 minutes of scheduler lateness plus 30 minutes of processing, the 15:00–16:30 window stays away from the worldwide date transitions at 10:00 and 12:00 UTC. In the previous simulation it matched 12:00 and 18:00: 1,335 days with a clear full window and a worst streak of 32 blocked days. At 09:00, only 859 windows were guaranteed clear; 1,334 had some opportunity. Boundary dates now also require their entire incoming range to be verified. Later dispatches always use the actual instant. Weekly delivery and an earliest permitted send time cannot be guaranteed.

**Expiry and cooldown choice for review.** Preserve the Sunday 15:00 UTC cutoff and its preceding seven days until the next Sunday cutoff. At that point only the newest due edition may dispatch. Older unsent recipients expire even if calendar restrictions or capacity prevented the entire edition from sending. This avoids stale catch-up and never broadens the seven-day matching window. A later probe in the same edition pages up to 200 outstanding recipients. A previous accepted or possibly accepted send imposes at least 168 elapsed hours across editions; an ambiguous request uses the end of its last lease as a conservative upper bound. A cooldown can therefore miss an edition. Same-edition retries remain subject to the independent provider window.

## Recovery and verification

The private ledger stores recipient/week, fingerprint, attempt and lease times, invalidation and provider acceptance. At the next edition opening, rows more than two edition weeks behind are pruned, including their private recommendation snapshots. A provider acknowledgement and the weekly stamp persist atomically. The acceptance count measures provider acknowledgements. It cannot establish inbox delivery. An identical retry may reuse the opaque key after a two-minute lease and before 23h55m from its first claim, inside Resend's 24-hour window. Visibility, address, consent or eligibility changes can suppress uncertain retries. Database checks and an external HTTP POST cannot form one transaction. A change after the final claim may race an already-started send.

For later owner approval, verify 0049–0051 first, keep the digest disabled, then apply 0052 as a single transaction, verify service-only RPC access, and deploy reviewed app code. The updated route fails closed if the migration is missing. Roll back application code only with the digest disabled. Retain the ledger while any attempt could still be ambiguous. Removing 0052's private schema, five public functions and triggers requires a separate reviewed migration after the incident window. Never manually replay uncertain claims or use a production job to verify rollout.

From a clean checkout on Windows, use Node 22, then run `npm ci`, `npm test` and `npm run verify`. To reproduce the SQL fixture in a disposable Docker Desktop PostgreSQL instance, use PowerShell below. It creates a temporary container with no published port and no host database credentials. Run from the repository root.

```powershell
$c = "digest-fixture-" + [guid]::NewGuid().ToString("N")
docker run -d --rm --name $c --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17
if ($LASTEXITCODE -ne 0) { throw "Fixture startup failed" }
try {
  $ready = $false
  for ($i=0; $i -lt 60; $i++) {
    docker exec $c pg_isready -U postgres
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 1
  }
  if (!$ready) { throw "Fixture database did not become ready" }
  foreach ($f in @("scripts/fixtures/weekly-digest-schema.sql",
    "supabase/migrations/0039_new_member_digest.sql",
    "supabase/migrations/0052_weekly_digest_claims.sql",
    "scripts/fixtures/weekly-digest-checks.sql")) {
    docker cp $f "${c}:/tmp/check.sql"
    if ($LASTEXITCODE -ne 0) { throw "Copy failed for $f" }
    docker exec $c psql -X -U postgres -v ON_ERROR_STOP=1 -f /tmp/check.sql
    if ($LASTEXITCODE -ne 0) { throw "SQL failed for $f" }
  }
} finally { docker stop $c }
```

The fixture exercises PostgreSQL functions and role grants with synthetic tables.

## Windows full-stack handoff

The Windows run at eac9e5c started the stack and applied migrations through 0052. The port guard then stopped the run before functional checks. Cleanup was reported complete. The formatted port summary cannot establish which address Docker exported. The old regex could also reject IPv6 loopback. Docker Desktop handles published-port forwarding separately from the container listener.

Stock CLI 3.5.0 emits numeric host and container ports without a host IP. The normal fixture runner now stops before initialization or service creation. A bridge default cannot establish an explicit per-port request. See the [pinned CLI formatter](https://github.com/supabase/cli/blob/v3.5.0/apps/cli/src/command-internal/db-bootstrap/docker-create-args.ts#L184), [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/) and [Desktop networking](https://docs.docker.com/desktop/features/networking/).

**Optional Windows diagnostic only.** Use a clean Windows PowerShell session in the reviewed detached worktree, Node 22, CLI 3.5.0, the local Docker Desktop Linux engine and an unused TCP port 55491. Select a trusted, already cached fixture image containing /bin/sleep. Replace the placeholder with its exact local tag.

```powershell
$img = docker image inspect --format '{{.Id}}' '<cached-fixture-image-tag>'
if ($LASTEXITCODE -ne 0) { throw "Cached fixture image required" }
powershell -NoProfile -File .\scripts\run-digest-local-stack.ps1 -DiagnosticImageId $img
```

The omitted-IP comparison container stays stopped. Only an explicitly IPv4-loopback-bound sleep process starts, after inspection of the requested mapping. Expect requested and actual probe addresses of 127.0.0.1. The script removes its two containers and private bridge. Return the SHA and sanitized diagnostic lines only. This probe cannot recover the previous stack's bindings or clear the fixture startup hold.

**Private functional rerun.** Use the owner's verified incremental bundle and exact commit in a fresh detached worktree. Run `powershell -NoProfile -File scripts/digest-private/windows.ps1 -ExpectedHead $sha`. Leave the stock CLI startup guard enabled. Prerequisites are Windows Docker Desktop in Linux-container mode, Node 22, Git, and trusted cached images for Node 22.23.5 bookworm-slim, PostgreSQL 17 bookworm, and the Auth and PostgREST versions used by CLI 3.5.0. Enter the two cached service tags when prompted. Missing prerequisites stop preparation. Preparation uses only the tracked Git archive and digest-pinned image inputs. npm installs the committed lockfile during image preparation. Docker build cache and the prepared image contain code and dependencies only and remain reusable.

All services and the runner share one private loopback-only network namespace. The controller inspects the stopped container, starts an inert gate, inspects live metadata and releases the gate. The runner checks devices and routes before starting PostgreSQL and periodically afterward. The controller rechecks Docker metadata during execution. Every writable fixture directory uses transient storage. Auth and PostgREST are genuine binaries. PostgreSQL bootstrap supplies the platform roles and an empty bucket catalog for migration 0019. Auth creates its JWT accessors. The image prebuilds Next with networking disabled, a loopback API URL and a public fixture placeholder. The runtime starts the compiled app from the read-only image. The local HTTP proxy routes only Auth and REST and maps the placeholder to the anonymous fixture credential. Session bearer tokens pass through intact. The fixture uses confirmed synthetic accounts, locally generated signing keys and simulated provider acceptance. Ordinary failure and interruption remove the run-labeled container and its transient data. A Windows shutdown or forcible host-process kill may interrupt cleanup: identify the exact run label before removing any orphan. No port publishing or host service is needed.

The first isolated run at dc931e7 passed real Auth, RPC permissions, age eligibility, concurrent claims, simulated acceptance, personalized RPC results and signed-out login continuation. It stopped at the signed-in edition page. PostgREST reported SQLSTATE 42703 because the RPC projection omitted its ordering column. The focused rerun recreates only necessary sessions, claims and fixtures, then checks the signed-in page with two learners of different profile creation dates, ordinary Browse, Suggested, both block directions and opt-out. A successful final line reads `Signed-in edition order, ordinary Browse, Suggested, both block directions and community opt-out passed.` No external email, production routes or cloud credentials are used.
