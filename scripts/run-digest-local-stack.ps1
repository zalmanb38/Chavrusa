# Run once in a fresh detached worktree, in a clean Windows PowerShell process.
param([string]$DiagnosticImageId)
$ErrorActionPreference = "Stop"
function CheckExit($step) { if ($LASTEXITCODE -ne 0) { throw "$step failed." } }
if ((node -p "process.versions.node.split('.')[0]") -ne "22") { throw "Node 22 required." }
if ((supabase --version) -notmatch '^3\.5\.0$') { throw "Use the verified Supabase CLI 3.5.0." }
if ((Get-ChildItem Env: | Where-Object Name -match 'SUPABASE|RESEND|TWILIO|SMTP|DATABASE_URL|CRON_SECRET|DOCKER_HOST')) {
  throw "Start a clean shell without inherited service bindings."
}
if ($DiagnosticImageId) {
  node scripts/digest-port-guard.mjs diagnose $DiagnosticImageId
  exit $LASTEXITCODE
}
# No override: a separate execution method must enforce every binding at creation.
node scripts/digest-port-guard.mjs stock-preflight
CheckExit "Pre-start isolation"
if ((Get-ChildItem -Force -File .env* | Where-Object Name -ne ".env.example") -or
    (Test-Path supabase/.temp/project-ref) -or (Test-Path supabase/config.*)) {
  throw "Use a fresh, unlinked worktree."
}
$endpoint = docker context inspect --format '{{.Endpoints.docker.Host}}'
CheckExit "Docker context lookup"
if ($endpoint -notmatch '^npipe:') { throw "Use the local Docker Desktop engine." }
if (Get-NetTCPConnection -State Listen -LocalPort 35419 -ErrorAction SilentlyContinue) {
  throw "Next fixture port is already occupied."
}
npm ci
CheckExit "npm ci"
$id = "digest133-" + [guid]::NewGuid().ToString("N")
$env:SUPABASE_HOME = Join-Path $PWD ".local-cli"
supabase init
CheckExit "Local initialization"
$f = "supabase/config.jsonc"
$text = Get-Content -Raw $f
$projectKey = '(?m)^(\s*"project_id"\s*:\s*)"[^"]+"'
if ([regex]::Matches($text,$projectKey).Count -ne 1 -or
    $text -notmatch '"port"\s*:\s*54321\b') { throw "Unexpected generated CLI configuration." }
$text = $text -replace $projectKey, ('${1}"' + $id + '"')
$text = $text -replace '\b5432([0-9])\b','5532$1'
[IO.File]::WriteAllText((Resolve-Path $f),$text)
docker network create --driver bridge --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 $id | Out-Null
CheckExit "Disposable loopback network"
$app = $null
try {
  supabase start --network-id $id | Out-Null
  CheckExit "Local stack startup"
  $status = supabase status -o json
  CheckExit "Local status"
  $local = ($status -join "`n") | ConvertFrom-Json
  if ($local.API_URL -ne "http://127.0.0.1:55321" -or !$local.ANON_KEY -or !$local.SERVICE_ROLE_KEY) {
    throw "Unexpected local API or keys."
  }
  node scripts/digest-port-guard.mjs verify-stack $id
  CheckExit "Structured fixture binding inspection"
  $env:NEXT_PUBLIC_SUPABASE_URL=$local.API_URL
  $env:NEXT_PUBLIC_SUPABASE_ANON_KEY=$local.ANON_KEY
  $env:SUPABASE_SERVICE_ROLE_KEY=$local.SERVICE_ROLE_KEY
  $env:NEW_MEMBER_DIGEST_ENABLED="false"
  $env:WELCOME_EMAIL_ENABLED="false"
  $env:NEXT_PUBLIC_REQUIRE_PHONE_VERIFICATION="false"
  $app = Start-Process node -ArgumentList 'node_modules/next/dist/bin/next','dev','-H','127.0.0.1','-p','35419' -PassThru
  $ready=$false
  for ($i=0;$i -lt 60;$i++) {
    if ($app.HasExited) { throw "Next exited during startup." }
    try {
      $res=Invoke-WebRequest -UseBasicParsing http://127.0.0.1:35419/en/login -TimeoutSec 5
      if ($res.StatusCode -eq 200) { $ready=$true; break }
    } catch { Start-Sleep -Seconds 1 }
  }
  if (!$ready) { throw "Next did not become ready." }
  $status | node scripts/check-digest-local-stack.mjs
  CheckExit "Signed-in edition regression"
} finally {
  if ($app -and !$app.HasExited) { taskkill /PID $app.Id /T /F | Out-Null }
  supabase stop --no-backup
  docker network rm $id | Out-Null
}
