$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$pgData = Join-Path $repoRoot ".pgdata"
$pgBin = "C:\Program Files\PostgreSQL\18\bin"
$pgPort = 5433
$logFile = Join-Path $repoRoot "postgres-local.log"

& "$pgBin\pg_isready.exe" -h 127.0.0.1 -p $pgPort 2>$null
if ($LASTEXITCODE -eq 0) {
    Write-Output "PostgreSQL is already running on 127.0.0.1:$pgPort."
    exit 0
}
& "$pgBin\pg_ctl.exe" -D $pgData -l $logFile -o "-p $pgPort" start
& "$pgBin\pg_isready.exe" -h 127.0.0.1 -p $pgPort
