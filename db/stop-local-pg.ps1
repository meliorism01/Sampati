$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$pgData = Join-Path $repoRoot ".pgdata"
$pgBin = "C:\Program Files\PostgreSQL\18\bin"

if (Test-Path (Join-Path $pgData "postmaster.pid")) {
    & "$pgBin\pg_ctl.exe" -D $pgData stop -m fast
} else {
    Write-Output "Local PostgreSQL is not running."
}
