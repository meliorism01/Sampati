# Sampati PostgreSQL Backup and Restore Guide

Sampati uses PostgreSQL 18 on `127.0.0.1:5433` locally (data directory `.pgdata/`, database `sobre_in`, user `sobre`) and is configured via `DATABASE_URL` for seamless migration to managed PostgreSQL (RDS, Cloud SQL, Neon, etc.).

## Create a Logical Backup (`pg_dump`)

```powershell
New-Item -ItemType Directory -Force -Path backups | Out-Null
$env:PGPASSWORD = "sobre_dev"
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" `
  -h 127.0.0.1 -p 5433 -U sobre -d sobre_in `
  -Fc -f "backups\sobre_in_$(Get-Date -Format yyyyMMdd_HHmmss).dump"
```

## Restore a Backup (`pg_restore`)

```powershell
$env:PGPASSWORD = "sobre_dev"
& "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" `
  -h 127.0.0.1 -p 5433 -U sobre -d sobre_in `
  --clean --if-exists --no-owner `
  "backups\<backup-file>.dump"
```

## Verify Double-Entry Ledger Integrity After Restore

```powershell
$env:PGPASSWORD = "sobre_dev"
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" `
  -h 127.0.0.1 -p 5433 -U sobre -d sobre_in `
  -c "SELECT COALESCE(SUM(debit_minor),0) AS debits, COALESCE(SUM(credit_minor),0) AS credits FROM ledger_entries;"
```
`debits` must always equal `credits`.
