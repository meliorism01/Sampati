$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$pgData = Join-Path $repoRoot ".pgdata"
$pgBin = "C:\Program Files\PostgreSQL\18\bin"
$pgPort = 5433
$pgUser = "sobre"
$pgDb = "sobre_in"
$logFile = Join-Path $repoRoot "postgres-local.log"

if (-not (Test-Path $pgBin)) {
    throw "PostgreSQL 18 binaries not found at $pgBin"
}

if (-not (Test-Path (Join-Path $pgData "PG_VERSION"))) {
    Write-Output "Initializing local PostgreSQL 18 cluster at $pgData..."
    $pwFile = Join-Path $env:TEMP "sobre_pg_pw.txt"
    "sobre_dev" | Set-Content -Path $pwFile -NoNewline -Encoding ASCII
    & "$pgBin\initdb.exe" -D $pgData -U $pgUser -A scram-sha-256 --pwfile="$pwFile" -E UTF8 --locale=C
    Remove-Item $pwFile -Force -ErrorAction SilentlyContinue
    if ($LASTEXITCODE -ne 0) { throw "initdb failed with exit code $LASTEXITCODE" }

    $confPath = Join-Path $pgData "postgresql.conf"
    Add-Content -Path $confPath -Value "`nport = $pgPort`nlisten_addresses = '127.0.0.1'`n"
} else {
    Write-Output "Local PostgreSQL cluster already initialized at $pgData."
}

$ready = & "$pgBin\pg_isready.exe" -h 127.0.0.1 -p $pgPort 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Output "Starting PostgreSQL 18 on 127.0.0.1:$pgPort..."
    & "$pgBin\pg_ctl.exe" -D $pgData -l $logFile -o "-p $pgPort" start
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl start failed with exit code $LASTEXITCODE" }
}

$env:PGPASSWORD = "sobre_dev"
$exists = & "$pgBin\psql.exe" -h 127.0.0.1 -p $pgPort -U $pgUser -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$pgDb'"
if ("$exists".Trim() -ne "1") {
    Write-Output "Creating database $pgDb..."
    & "$pgBin\createdb.exe" -h 127.0.0.1 -p $pgPort -U $pgUser $pgDb
    if ($LASTEXITCODE -ne 0) { throw "createdb failed with exit code $LASTEXITCODE" }
} else {
    Write-Output "Database $pgDb already exists."
}

& "$pgBin\pg_isready.exe" -h 127.0.0.1 -p $pgPort -U $pgUser -d $pgDb
