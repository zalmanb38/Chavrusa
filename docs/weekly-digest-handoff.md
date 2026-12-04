# Weekly new-member digest handoff

## Matching and template data

The weekly cutoff is Sunday at 15:00 UTC. Each edition counts new profiles created in the seven days ending at that cutoff, after any later previous digest stamp. It freezes the candidate recipient set once. Both people must be named, active, looking, unsuspended, and phone-verified when Browse requires it. Migration 0050 requires the **viewer** to have confirmed their age. Its policy deliberately keeps unconfirmed learners visible to otherwise eligible viewers. The recipient also needs a confirmed, usable account address and community email enabled.

Each newcomer contributes once when there is a shared current subject other than “other”, a shared spoken language and a compatible meeting preference (same mode or either person accepts both). A block in either direction excludes the newcomer from both count and subject union. Match or connection status on another subject plays no part.

The render-only interface is `weeklyDigestTemplateData(row, locale)`. Null means the data is unusable. A valid result contains only the recipient's trimmed `profileName` (null means use the approved anonymous greeting), `locale`, `matchingCount`, `subjects[{ id, browsePath }]` and `primaryBrowsePath`. These paths are locale-prefixed. Use them as site-relative destinations without adding the locale again. The existing sender separately holds the transport address and signed unsubscribe details. Do not include those in the template data or logs.

**Destination decision.** Existing list Browse accepts one or more `topic` query parameters. These paths narrow to the selected subjects and can include older learners. Suggested deliberately ignores filters. Signed-out visitors see the existing Browse wall. It does not carry these filters through sign-in. For exact weekly results, approve a signed-in Browse list filter scoped to an edition date, using the same visibility and matching rules and a safe relative return path after sign-in. That change needs separate Browse and authentication review. The existing email button still goes to Browse while the destination and Claude's template are pending. Never put member identifiers or names in these URLs.

## Calendar and scheduler decisions

The reusable gate uses Node's offline ICU Hebrew calendar and Diaspora dates. Each required location supplies an IANA zone and a trusted sunset instant for that same local civil day. A restricted civil date remains blocked through midnight. From sunset the incoming Hebrew date must also be clear. This deliberately includes the evening before a minor fast. Friday and Saturday remain blocked in full. Chanukah alone is allowed. Unknown inputs defer. Review this conservative evening policy before activation.

**Location decision.** There is no verified recipient time zone or approved sender location in the source. Decide whether both sender and recipient locations must clear the gate and which trusted source supplies coordinates/time zone and sunset (including polar or missing data). The digest adapter currently returns unknown. It cannot dispatch even if the digest flag is toggled. Language, country and server time are unsuitable fallbacks. The immediate welcome and transactional paths do not call this gate.

**Scheduling decision.** For later approval, replace the existing Sunday probe with one daily probe at 15:00 UTC on the same endpoint. A permitted probe would work on the oldest pending edition, up to 200 at a time. It can drain overflow across probes. The immutable Sunday cutoff and unique recipient/week claim prevent new editions on ordinary weekdays. If an entire week has no opened edition, report the gap without reconstructing historical audiences. A persisted edition can span another Sunday. The next edition can therefore follow soon after a delayed one. Decide whether an additional minimum interval is wanted before approving the scheduling change. A permitted local day with no eligible probe instant cannot be guaranteed by a single daily probe.

## Recovery and verification

The private ledger stores recipient/week, fingerprint, attempt and lease times, invalidation and provider acceptance. A later edition opening prunes completed editions more than one week behind. A provider acknowledgement and the weekly stamp persist atomically. The acceptance count measures provider acknowledgements. It cannot establish inbox delivery. An identical retry may reuse the opaque key after a two-minute lease and before 23h55m from its first claim, inside Resend's 24-hour window. Visibility, address, consent or eligibility changes can suppress uncertain retries. Database checks and an external HTTP POST cannot form one transaction. A change after the final claim may race an already-started send.

For later owner approval, verify 0049–0051 first, keep the digest disabled, then apply 0052 as a single transaction, verify service-only RPC access, and deploy reviewed app code. The updated route fails closed if the migration is missing. Roll back application code only with the digest disabled. Retain the ledger while any attempt could still be ambiguous. Removing 0052's private schema, four public functions and triggers requires a separate reviewed migration after the incident window. Never manually replay uncertain claims or use a production job to verify rollout.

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

The fixture exercises PostgreSQL functions and role grants with synthetic tables. Full-stack Supabase Auth/PostgREST and actual inbox delivery are outside this fixture.
