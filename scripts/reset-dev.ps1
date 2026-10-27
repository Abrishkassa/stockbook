#requires -Version 5.1
<#
.SYNOPSIS
  Resets the local Stockbook development database and optionally starts a clean demo.

.DESCRIPTION
  This is destructive: it stops the local Stockbook API, drops the local `stockbook`
  database in the repo's .pgdata cluster (127.0.0.1:5435), recreates it, applies the
  migrations, and then runs dev-up.ps1 to create the Development owner and clean demo
  data. Use -NoStart to stop after the empty migrated database is ready.

  It never touches a remote database and does not require a PostgreSQL password.

.EXAMPLE
  .\scripts\reset-dev.ps1

.EXAMPLE
  .\scripts\reset-dev.ps1 -NoStart
#>
param(
    [int]$ApiPort = 5199,
    [switch]$NoStart,
    [switch]$NoSeed,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$data = Join-Path $root ".pgdata"
$dbPort = 5435
$dbName = "stockbook"

function Step($m) { Write-Host ""; Write-Host "== $m" -ForegroundColor Cyan }
function Info($m) { Write-Host "   $m" }
function Fail($m) { Write-Host ""; Write-Host "ERROR: $m" -ForegroundColor Red; exit 1 }

# ---- hard safety guard: this script is destructive, so the target must be proven local ----
$expectedData = [IO.Path]::GetFullPath((Join-Path $root ".pgdata"))
if ([IO.Path]::GetFullPath($data) -ne $expectedData) {
    Fail "Refusing to reset: the target data directory must be the repo's .pgdata."
}
if ($dbPort -ne 5435 -or $dbName -ne "stockbook") {
    Fail "Refusing to reset: target must be database '$dbName' on 127.0.0.1:5435."
}

# libpq environment variables can silently retarget a command. Reject any non-local
# override instead of trusting that -h/-p win in every caller.
$envHost = [Environment]::GetEnvironmentVariable("PGHOST")
if ($envHost -and $envHost -ne "127.0.0.1") {
    Fail "Refusing to reset: PGHOST points at '$envHost', not 127.0.0.1."
}
$envPort = [Environment]::GetEnvironmentVariable("PGPORT")
if ($envPort -and $envPort -ne "5435") {
    Fail "Refusing to reset: PGPORT points at '$envPort', not 5435."
}
$envDatabase = [Environment]::GetEnvironmentVariable("PGDATABASE")
if ($envDatabase -and $envDatabase -ne $dbName) {
    Fail "Refusing to reset: PGDATABASE points at '$envDatabase', not '$dbName'."
}
if ([Environment]::GetEnvironmentVariable("PGSERVICE") -or
    [Environment]::GetEnvironmentVariable("PGSERVICEFILE")) {
    Fail "Refusing to reset while PGSERVICE or PGSERVICEFILE is set."
}

# ---- locate PostgreSQL (same discovery rule as dev-up.ps1) ----
$pgBin = $null
if (Get-Command pg_config -ErrorAction SilentlyContinue) {
    $candidate = (& pg_config --bindir) | Select-Object -First 1
    if ($candidate -and (Test-Path (Join-Path $candidate "initdb.exe"))) { $pgBin = $candidate }
}
if (-not $pgBin) {
    $pgBin = Get-ChildItem "C:\Program Files\PostgreSQL" -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^\d+$' } |
        Sort-Object { [int]$_.Name } -Descending |
        ForEach-Object { Join-Path $_.FullName "bin" } |
        Where-Object { Test-Path (Join-Path $_ "initdb.exe") } |
        Select-Object -First 1
}
if (-not $pgBin) { Fail "PostgreSQL not found. Run .\scripts\dev-up.ps1 once to create the local cluster." }
function PgExe($name) { Join-Path $pgBin $name }

if (-not (Test-Path (Join-Path $data "PG_VERSION"))) {
    Fail "Local cluster not found at $data. Run .\scripts\dev-up.ps1 once first."
}

Step "Stopping the local API"
$apiProcesses = Get-Process Stockbook.Api -ErrorAction SilentlyContinue
if ($apiProcesses) {
    $apiProcesses | Stop-Process -Force
    Info "stopped Stockbook.Api process(es)"
    Start-Sleep -Seconds 2
} else {
    Info "not running"
}
if (Get-NetTCPConnection -State Listen -LocalPort $ApiPort -ErrorAction SilentlyContinue) {
    Fail "port $ApiPort is still in use. Stop the process using it, then rerun this script."
}

Step "Starting the local PostgreSQL cluster"
& (PgExe "pg_isready.exe") -h 127.0.0.1 -p $dbPort -q
if ($LASTEXITCODE -ne 0) {
    $log = Join-Path $data "server.log"
    Start-Process -FilePath (PgExe "pg_ctl.exe") `
        -ArgumentList @('-D', "`"$data`"", '-l', "`"$log`"", '-w', 'start') `
        -WindowStyle Hidden | Out-Null
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        & (PgExe "pg_isready.exe") -h 127.0.0.1 -p $dbPort -q
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { Fail "PostgreSQL did not start. See $log" }
    Info "started"
} else {
    Info "already running"
}

Step "Dropping and recreating database '$dbName'"
$sqlFile = Join-Path $env:TEMP "stockbook-reset-$([Guid]::NewGuid().ToString('N')).sql"
@"
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = '$dbName' AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS "$dbName";
"@ | Set-Content -Path $sqlFile -Encoding ascii

& (PgExe "psql.exe") -w -h 127.0.0.1 -p $dbPort -U postgres -d postgres -f $sqlFile | Out-Null
Remove-Item $sqlFile -ErrorAction SilentlyContinue
if ($LASTEXITCODE -ne 0) { Fail "Could not drop '$dbName'." }

& (PgExe "createdb.exe") -w -h 127.0.0.1 -p $dbPort -U postgres $dbName
if ($LASTEXITCODE -ne 0) { Fail "Could not create '$dbName'." }
Info "empty database created"

Step "Applying migrations"
$env:ConnectionStrings__Default = "Host=127.0.0.1;Port=$dbPort;Database=$dbName;Username=postgres"
Push-Location (Join-Path $root "backend")
try {
    & dotnet ef database update -p src/Stockbook.Infrastructure -s src/Stockbook.Api
    if ($LASTEXITCODE -ne 0) { Fail "Migrations failed." }
} finally {
    Pop-Location
}
Info "schema up to date"

if ($NoStart) {
    Step "Done"
    Info "Database '$dbName' is clean. Run .\scripts\dev-up.ps1 to start the API and seed demo data."
    return
}

Step "Starting the API and seeding clean demo data"
$devUpArgs = @{ ApiPort = $ApiPort }
if ($NoSeed) { $devUpArgs.NoSeed = $true }
if ($NoBrowser) { $devUpArgs.NoBrowser = $true }
& (Join-Path $PSScriptRoot "dev-up.ps1") @devUpArgs
