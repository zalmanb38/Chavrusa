# In a clean detached worktree. Build preparation precedes the networkless run.
param([Parameter(Mandatory)][string]$ExpectedHead)
$ErrorActionPreference = "Stop"
function Checked($step) { if ($LASTEXITCODE -ne 0) { throw "$step failed." } }
if ($ExpectedHead -notmatch '^[a-f0-9]{40}$' -or (git rev-parse HEAD) -ne $ExpectedHead -or (git status --porcelain)) { throw "Expected a clean, pinned worktree." }
if ((node -p "process.versions.node.split('.')[0]") -ne '22') { throw "Use Node 22." }
if ($env:DOCKER_HOST -or $env:DOCKER_CONTEXT -or (docker context inspect --format '{{.Endpoints.docker.Host}}') -notmatch '^npipe:////\./pipe/docker(DesktopLinuxEngine|_engine)$') { throw "Use local Windows Docker Desktop." }
if ((docker info --format '{{.OSType}}') -ne 'linux') { throw "Linux containers required." }
$root = Join-Path ([IO.Path]::GetTempPath()) ("digest133-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $root | Out-Null
try {
  $argsList = @()
  $sources = @(
    @("NODE_IMAGE","node:22.23.5-bookworm-slim","(?:docker.io/library/)?node"),
    @("DB_IMAGE","postgres:17-bookworm","(?:docker.io/library/)?postgres"),
    @("AUTH_IMAGE","", "(?:(?:docker.io/)?supabase/|public.ecr.aws/supabase/)gotrue"),
    @("REST_IMAGE","", "(?:(?:docker.io/)?postgrest/|public.ecr.aws/supabase/)postgrest")
  )
  foreach ($source in $sources) {
    $tag = $source[1]
    if (!$tag) { $tag = Read-Host ("Exact previously cached CLI 3.5.0 " + $source[0] + " image tag") }
    if ($tag -notmatch ('^' + $source[2] + ':[A-Za-z0-9_.-]+$')) { throw "Expected an official versioned local tag." }
    $digests = docker image inspect --format '{{json .RepoDigests}}' $tag 2>$null
    Checked "Trusted local image lookup"
    $pattern = '^' + $source[2] + '@sha256:[a-f0-9]{64}$'
    $pin = @((ConvertFrom-Json $digests) | Where-Object {$_ -cmatch $pattern}) | Select-Object -First 1
    if (!$pin) { throw "Expected official cached repository digest." }
    $argsList += @("--build-arg", ($source[0] + "=" + $pin))
  }
  $context = Join-Path $root "src"
  New-Item -ItemType Directory -Path $context | Out-Null
  git archive -o "$root/src.tar" $ExpectedHead
  Checked "Export reviewed sources"
  tar -xf "$root/src.tar" -C $context
  Checked "Unpack reviewed sources"
  # Quiet preparation. No host env files, mounts, secrets or build credentials.
  docker build -q --iidfile "$root/image" @argsList -f "$context/scripts/digest-private/Dockerfile" $context *> $null
  Checked "Prepare pinned Linux fixture image"
  $img = (Get-Content -Raw "$root/image").Trim()
  if ($img -notmatch '^sha256:[a-f0-9]{64}$') { throw "Expected immutable image ID." }
  node scripts/digest-private/run.mjs $img
  Checked "Private integration"
} finally {
  Remove-Item -LiteralPath $root -Recurse -Force
}
