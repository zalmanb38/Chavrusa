# Weekly new-member digest handoff

## Matching and template data

The weekly cutoff is Sunday at 15:00 UTC. Each edition counts new profiles created in the seven days ending at that cutoff. It freezes the candidate recipient set once. Both people must be named, active, looking, unsuspended, and phone-verified when Browse requires it. Digest sending and edition Browse require recorded age confirmation on both sides. Ordinary Browse retains its existing viewer policy. The recipient also needs a confirmed, usable account address and community email enabled.

Each newcomer contributes once when there is a shared current subject other than “other”, a shared spoken language and a compatible meeting preference (same mode or either person accepts both). A block in either direction excludes the newcomer from both count and subject union. Match or connection status on another subject plays no part.

The render-only interface is `weeklyDigestTemplateData(row, locale)`. Null means the data is unusable. A valid result contains only the recipient's trimmed `profileName` (null means use the approved anonymous greeting), `locale`, `matchingCount`, `subjects[{ id, browsePath }]` and `primaryBrowsePath`. These paths are locale-prefixed. Use them as site-relative destinations without adding the locale again. The existing sender separately holds the transport address and signed unsubscribe details. Do not include those in the template data or logs.

**Edition destinations.** The primary path contains only the locale and Sunday edition date. Subject links add one allowlisted subject. The email button uses the primary path. The signed-out edition route rebuilds an internal return path and goes through existing sign-in. The server obtains the viewer from Auth and alone supplies the current phone policy. It intersects the privately recorded recipient/edition/member/subject pairs with current matching eligibility. An accepted edition claim is required. Links return an empty list when unknown or 21 days past the cutoff, even if scheduling stops. If the provider accepts but the database acknowledgement fails, the link remains empty until that acknowledgement is safely recovered. Ordinary Browse and Suggested keep their existing selection logic. Claude owns any future subject-link rendering and copy.

## Calendar investigation

The disconnected global candidate needs no location data, coordinates, sunset lookup or network. For an actual instant it enumerates every civil date from UTC−12 to UTC+14, blocks Fridays and Saturdays on either candidate date, and checks **both** the Hebrew dates corresponding to each local civil day and the next. This treats the next Hebrew date as potentially active all day. It can reject a valid morning before a restricted evening. This is a conservative model of civil-date mapping, not a ruling on the halachic date line or how to determine a day where sunset is absent. Owner approval is needed for those assumptions. The production-facing digest adapter continues to return unknown.

Using Node 22, the system zoneinfo inventory had 599 names. Quarterly seasonal samples in 2026–2035 (including America/New_York, Asia/Jerusalem, Asia/Kathmandu, Pacific/Chatham and Pacific/Kiritimati) stayed within the envelope. Enumeration includes every intermediate local date regardless of DST or fractional offset. The study is bounded to 2026–2035; other years return unknown. The candidate's decision agreed at all 87,648 hourly instants with a separate calculation using offline Hebcal Core 6.17.1 Diaspora holidays, observed fasts, Chol Hamoed and the specified eves and Purim days. The eve marker for Tisha B'Av is represented by checking the incoming Hebrew date. Hebcal was used for verification only. [Hebcal holiday definitions](https://www.hebcal.com/holidays/)

Run `node scripts/digest-calendar-study.mjs` with Node 22. The simulation examined 3,652 days. Its blocked streaks measure consecutive missed daily probes, before batching or recipient cooldown.

| Fixed UTC probe | Allowed days | Longest blocked streak | Complete Sunday–Saturday weeks without a probe |
|---|---:|---:|---:|
| 00, 06 | 1,334 | 32 | 46 |
| 10, 11 | 859 | 33 | 74 |
| 12, 15, 18, 23 | 1,335 | 32 | 46 |

At 15:00 UTC the Chanukah week of December 6, 2026 permits Sunday through Tuesday. The Passover week starting March 29 permits Sunday only. September 5 through October 6, 2029 blocks every 15:00 probe. At 10:00 and 11:00 UTC, three civil dates may need to clear simultaneously. For comparison, applying Friday/Saturday only to the current civil date, while still vetting incoming holidays, shortened the maximum 15:00 blackout to 27 probes. That alternative also requires observance approval. A daily probe cannot promise weekly delivery or the earliest permitted instant. Re-evaluate at actual dispatch time. The local draft proposes 15:00 UTC daily on the existing endpoint. The published schedule is still weekly.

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

Use a new disposable local worktree at the reported **local** commit, with Node 22, Supabase CLI and Docker Desktop. Start with no project dotenv files or production environment bindings. The fixture refuses any API URL except `http://127.0.0.1:55321`. Never link a hosted project. CLI initialization below is local to the disposable worktree.

```powershell
npm ci
supabase init
$f = "supabase/config.toml"
$toml = Get-Content -Raw $f
$toml = $toml -replace '(?m)^project_id = ".*"$','project_id = "digest-133-fixture"'
$toml = $toml -replace '5432([0-9])','5532$1'
[IO.File]::WriteAllText((Resolve-Path $f),$toml)
supabase start
if ($LASTEXITCODE -ne 0) { throw "Isolated stack startup failed" }
$local = supabase status -o json | ConvertFrom-Json
if ($local.API_URL -ne "http://127.0.0.1:55321") { throw "Wrong local stack" }
$env:NEXT_PUBLIC_SUPABASE_URL = $local.API_URL
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $local.ANON_KEY
$env:SUPABASE_SERVICE_ROLE_KEY = $local.SERVICE_ROLE_KEY
$env:NEW_MEMBER_DIGEST_ENABLED = "false"
$env:WELCOME_EMAIL_ENABLED = "false"
$env:NEXT_PUBLIC_REQUIRE_PHONE_VERIFICATION = "false"
node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 35419
```

Wait for Next to report ready. In a second PowerShell terminal in that worktree run:

```powershell
supabase status -o json | node scripts/check-digest-local-stack.mjs
```

The runner uses confirmed synthetic Auth accounts and a real password session, never requests email delivery, exercises the service and denied client RPCs through local PostgREST, simulates provider acceptance, verifies edition Browse before/after login, ordinary Browse, Suggested, blocking and opt-out. Mailpit is confined to the local test stack. The separate fake-provider route tests cover actual request construction and ambiguity. Stop Next with Ctrl+C and use `supabase stop --no-backup` in this disposable worktree to discard the synthetic instance. Do not rerun against populated fixtures. Cloud had no cached stack images; this full-stack procedure was prepared but not executed there.
