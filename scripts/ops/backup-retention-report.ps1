# Read-only report of the manual database backups: age, and what the 90-day policy says to do.
# It NEVER deletes anything. Deleting a backup is a separate, deliberate step by the owner.
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\ops\backup-retention-report.ps1
param([string]$Root = "$env:USERPROFILE\ChavrusaBackups", [int]$Days = 90)
if (-not (Test-Path $Root)) { Write-Host "No backup folder at $Root"; exit 0 }
$folders = Get-ChildItem $Root -Directory | Sort-Object LastWriteTime -Descending
if (-not $folders) { Write-Host "No backups found."; exit 0 }
$newest = $folders[0].Name
foreach ($f in $folders) {
  $age = [int]((Get-Date) - $f.LastWriteTime).TotalDays
  $portable = Test-Path (Join-Path $f.FullName "chavrusa-portable.tar.aes")
  $verdict =
    if ($f.Name -eq $newest) { "KEEP - newest backup (always kept)" }
    elseif ($age -ge $Days) { "OLDER THAN $Days DAYS - eligible for deletion with the owner's approval, together with every copy of its portable file" }
    else { "keep - $($Days - $age) days until eligible" }
  "{0}  age {1,3} days  portable file: {2}  ->  {3}" -f $f.Name, $age, ($(if ($portable) { "yes" } else { "no" })), $verdict
}
if ($folders[0].LastWriteTime -lt (Get-Date).AddDays(-30)) {
  Write-Host ""
  Write-Host "The newest backup is more than 30 days old. Take a fresh verified backup before deleting any older one."
}
