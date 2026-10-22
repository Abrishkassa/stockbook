#requires -Version 5.1
<#
.SYNOPSIS
  One command to run Stockbook locally: local PostgreSQL, migrations, demo data, API, Swagger.

.DESCRIPTION
  The database lives in .pgdata/ inside the repo (gitignored) and listens on
  127.0.0.1:5435 with trust authentication, so there is no password to forget.
  It is started automatically if it is not already running.

  Needs the PostgreSQL binaries (initdb, pg_ctl, psql) and dotnet-ef:
      dotnet tool install --global dotnet-ef --version 8.0.11

.EXAMPLE
  .\scripts\dev-up.ps1

.EXAMPLE
  .\scripts\dev-up.ps1 -NoBrowser
#>
param(
    [int]$ApiPort = 5199,
    [switch]$NoSeed,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root "backend\src\Stockbook.Api"
$data = Join-Path $root ".pgdata"
$log = Join-Path $data "server.log"
$dbPort = 5435
$dbName = "stockbook"
$base = "http://localhost:$ApiPort"

function Step($m) { Write-Host ""; Write-Host "== $m" -ForegroundColor Cyan }
function Info($m) { Write-Host "   $m" }
function Fail($m) { Write-Host ""; Write-Host "ERROR: $m" -ForegroundColor Red; exit 1 }

# ---- locate the PostgreSQL binaries ----
Step "PostgreSQL"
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
if (-not $pgBin) { Fail "PostgreSQL not found. Install it or put its bin folder on PATH." }
$pgBin = (Get-Item $pgBin).FullName   # expand 8.3 short paths so the printed psql command is readable
function PgExe($name) { Join-Path $pgBin $name }
Info "binaries: $pgBin"

# ---- local cluster: trust auth, loopback only ----
Step "Local database in .pgdata (127.0.0.1:$dbPort, no password)"
if (-not (Test-Path (Join-Path $data "PG_VERSION"))) {
    if (Test-Path $data) { Fail "$data exists but is not a PostgreSQL data directory. Delete it and rerun." }
    & (PgExe "initdb.exe") -D $data -U postgres -A trust -E UTF8 --locale=C | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail "initdb failed." }
    Add-Content (Join-Path $data "postgresql.conf") "`nport = $dbPort`nlisten_addresses = '127.0.0.1'"
    Info "created (trust auth, loopback only)"
} else {
    Info "exists"
}

& (PgExe "pg_isready.exe") -h 127.0.0.1 -p $dbPort -q
$isReady = ($LASTEXITCODE -eq 0)
if (-not $isReady) {
    Start-Process -FilePath (PgExe "pg_ctl.exe") `
        -ArgumentList @('-D', "`"$data`"", '-l', "`"$log`"", '-w', 'start') `
        -WindowStyle Hidden | Out-Null
    for ($i = 0; $i -lt 30; $i++) {
        & (PgExe "pg_isready.exe") -h 127.0.0.1 -p $dbPort -q
        if ($LASTEXITCODE -eq 0) { $isReady = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $isReady) { Fail "PostgreSQL did not start. See $log" }
    Info "started"
} else {
    Info "already running"
}

$env:PGPASSWORD = ""
$exists = & (PgExe "psql.exe") -w -h 127.0.0.1 -p $dbPort -U postgres -d postgres -tAc "select 1 from pg_database where datname='$dbName'"
if ("$exists".Trim() -ne "1") {
    & (PgExe "createdb.exe") -w -h 127.0.0.1 -p $dbPort -U postgres $dbName
    if ($LASTEXITCODE -ne 0) { Fail "Could not create database '$dbName'." }
    Info "database '$dbName' created"
} else {
    Info "database '$dbName' ready"
}

# ---- migrations ----
# A running API locks Stockbook.Api.dll, so `dotnet ef` cannot rebuild while it is up.
$alreadyListening = $null -ne (Get-NetTCPConnection -State Listen -LocalPort $ApiPort -ErrorAction SilentlyContinue)
$apiAlreadyUp = $false
if ($alreadyListening) {
    try { $apiAlreadyUp = (Invoke-RestMethod "$base/health" -TimeoutSec 2).status -eq "ok" } catch { $apiAlreadyUp = $false }
}

Step "Applying migrations"
if ($apiAlreadyUp) {
    Info "API already running on $ApiPort - skipping migrations (stop it and rerun to apply new ones)"
} else {
    & dotnet ef --version *> $null
    if ($LASTEXITCODE -ne 0) { Fail "dotnet-ef is missing. Run: dotnet tool install --global dotnet-ef --version 8.0.11" }

    $env:ConnectionStrings__Default = "Host=127.0.0.1;Port=$dbPort;Database=$dbName;Username=postgres"
    Push-Location (Join-Path $root "backend")
    try {
        & dotnet ef database update -p src/Stockbook.Infrastructure -s src/Stockbook.Api
        if ($LASTEXITCODE -ne 0) { Fail "Migrations failed. See the output above." }
    } finally {
        Pop-Location
    }
    Info "schema up to date"
}

# ---- API ----
Step "Starting the API on port $ApiPort"
if ($apiAlreadyUp) {
    Info "already running on $ApiPort - reusing it"
} elseif ($alreadyListening) {
    Fail "port $ApiPort is in use, but it is not Stockbook (no healthy /health response)."
} else {
    $env:ASPNETCORE_ENVIRONMENT = "Development"
    $env:ASPNETCORE_URLS = $base
    # --no-launch-profile: launchSettings.json hardcodes port 5264 and would beat ASPNETCORE_URLS.
    $command = "`$host.UI.RawUI.WindowTitle = 'Stockbook API'; dotnet run --project '$project' --no-launch-profile --urls '$base'"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $command | Out-Null
}

$healthy = $false
for ($i = 0; $i -lt 45; $i++) {
    try {
        if ((Invoke-RestMethod "$base/health" -TimeoutSec 2).status -eq "ok") { $healthy = $true; break }
    } catch { }
    Start-Sleep -Seconds 2
}
if (-not $healthy) { Fail "The API did not answer on $base/health. Check the 'Stockbook API' window for errors." }
Info "healthy"

# ---- log in: everything except /health and /api/auth/login needs a token ----
Step "Logging in"
$login = Invoke-RestMethod -Method Post -Uri "$base/api/auth/login" -TimeoutSec 10 -UseBasicParsing `
    -ContentType "application/json" `
    -Body (@{ email = "owner@dev.local"; password = "Dev-Password-123!" } | ConvertTo-Json)
$headers = @{ Authorization = "Bearer $($login.token)" }
Info "owner@dev.local, business $($login.businessId)"

# ---- demo data ----
function Post($path, $body) {
    Invoke-RestMethod -Method Post -Uri "$base$path" -Headers $headers `
        -ContentType "application/json" -Body ($body | ConvertTo-Json -Depth 8)
}

if (-not $NoSeed) {
    # PowerShell 5.1 turns an empty JSON array into $null, and @($null).Count is 1.
    $existing = Invoke-RestMethod "$base/api/items" -Headers $headers
    $existingCount = if ($null -eq $existing) { 0 } else { @($existing).Count }

    if ($existingCount -gt 0) {
        Step "Demo data"
        Info "already present ($existingCount items) - not seeding again"
    } else {
        Step "Creating demo data"
        $cement = Post "/api/items" @{
            name = "Cement 50kg"; sku = "CEM-50"; baseUnit = "kg"; reorderLevel = 500
            conversions = @(@{ unitName = "bag"; factorToBase = 50 })
        }
        $rebar = Post "/api/items" @{
            name = "Rebar 12mm"; sku = "RB-12"; baseUnit = "kg"; reorderLevel = 300; conversions = @()
        }
        $tiles = Post "/api/items" @{
            name = "Tiles 60x60"; sku = "TL-6060"; baseUnit = "m2"; reorderLevel = 20
            conversions = @(@{ unitName = "box"; factorToBase = 1.44 })
        }
        Info "3 items (cement sold by bag, tiles by box, rebar by kg)"

        Post "/api/stock/receive" @{ itemId = $cement.id; quantity = 2000; unit = "kg"; note = "opening stock" } | Out-Null
        Post "/api/stock/receive" @{ itemId = $rebar.id; quantity = 1500; unit = "kg"; note = "opening stock" } | Out-Null
        Post "/api/stock/receive" @{ itemId = $tiles.id; quantity = 100; unit = "m2"; note = "opening stock" } | Out-Null
        Info "opening stock received"

        $customer = Post "/api/customers" @{ name = "Abebe Construction"; phone = "+251911000000"; creditLimit = 100000 }
        Info "1 customer"

        $cash = Post "/api/invoices" @{
            type = "Cash"
            lines = @(@{ itemId = $cement.id; unit = "bag"; quantity = 3; unitPrice = 700 })
        }
        Info "cash invoice $($cash.number): 3 bags of cement = $($cash.total) ETB"

        $credit = Post "/api/invoices" @{
            type = "Credit"; customerId = $customer.id
            lines = @(@{ itemId = $tiles.id; unit = "box"; quantity = 10; unitPrice = 1200 })
        }
        Info "credit invoice $($credit.number): 10 boxes of tiles = $($credit.total) ETB"
    }
}

Step "Stock on hand (from the API)"
$itemsNow = Invoke-RestMethod "$base/api/items" -Headers $headers
if ($null -eq $itemsNow) {
    Write-Host "   (no items yet)"
} else {
    $itemsNow | Select-Object name, baseUnit, balance, isLow |
        Format-Table -AutoSize | Out-String | Write-Host
}

Step "Invoices in the database"
# -c would split this multi-line string into separate arguments on PowerShell 5.1.
$sql = @"
select i."Number", case i."Type" when 1 then 'Cash' else 'Credit' end as "Type",
       coalesce(sum(l."LineTotal"), 0) as "Total ETB", count(l."Id") as "Lines"
from "Invoices" i left join "InvoiceLine" l on l."InvoiceId" = i."Id"
group by i."Number", i."Type" order by i."Number";
"@
$sqlFile = Join-Path $env:TEMP "stockbook-invoices.sql"
Set-Content $sqlFile $sql -Encoding ascii
& (PgExe "psql.exe") -w -h 127.0.0.1 -p $dbPort -U postgres -d $dbName -f $sqlFile
Remove-Item $sqlFile -ErrorAction SilentlyContinue

# ---- what to open next ----
Step "Open this"
Write-Host "   Swagger:   $base/swagger" -ForegroundColor Green
Write-Host "   Login:     owner@dev.local / Dev-Password-123!" -ForegroundColor Green
Write-Host "   Database:  127.0.0.1:$dbPort, trust auth (no password), data in .pgdata" -ForegroundColor Green
Write-Host "   psql:      & `"$pgBin\psql.exe`" -h 127.0.0.1 -p $dbPort -U postgres -d $dbName" -ForegroundColor Green
Write-Host "   Stop db:   & `"$pgBin\pg_ctl.exe`" -D .pgdata stop" -ForegroundColor Green
Write-Host ""
Write-Host "   In Swagger: POST /api/auth/login with the login above, copy the token,"
Write-Host "   click Authorize and paste it. Then try POST /api/invoices."
Write-Host "   The API runs in the 'Stockbook API' window; close it to stop the server."

if (-not $NoBrowser) { Start-Process "$base/swagger" | Out-Null }
