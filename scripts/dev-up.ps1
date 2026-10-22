#requires -Version 5.1
<#
.SYNOPSIS
  Starts Stockbook locally in one command: creates the database, applies migrations,
  launches the API, fills in demo data and opens Swagger.

.DESCRIPTION
  Needs .NET 8 SDK, PostgreSQL (psql and createdb on PATH) and dotnet-ef:
      dotnet tool install --global dotnet-ef --version 8.0.11
  Docker is not required.

  The API runs in its own PowerShell window so you can watch the logs.
  Close that window to stop the API.

.EXAMPLE
  .\scripts\dev-up.ps1

.EXAMPLE
  .\scripts\dev-up.ps1 -DbPort 5434 -DbPassword "secret" -NoBrowser
#>
param(
    [string]$DbHost = "localhost",
    [int]$DbPort = 5432,
    [string]$DbUser = "postgres",
    [string]$DbPassword,
    [string]$DbName = "stockbook",
    [int]$ApiPort = 5199,
    [switch]$NoSeed,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root "backend\src\Stockbook.Api"
$businessId = "00000000-0000-0000-0000-000000000001"
$base = "http://localhost:$ApiPort"

function Step($m) { Write-Host ""; Write-Host "== $m" -ForegroundColor Cyan }
function Info($m) { Write-Host "   $m" }
function Fail($m) { Write-Host ""; Write-Host "ERROR: $m" -ForegroundColor Red; exit 1 }

Step "Checking tools"
foreach ($tool in @("dotnet", "psql", "createdb")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Fail "'$tool' is not on PATH. Install PostgreSQL or add its bin folder to PATH."
    }
}
& dotnet ef --version *> $null
if ($LASTEXITCODE -ne 0) {
    Fail "dotnet-ef is missing. Run: dotnet tool install --global dotnet-ef --version 8.0.11"
}
Info "dotnet, psql and dotnet-ef found"

Step "Connecting to PostgreSQL at ${DbHost}:${DbPort}"
$env:PGPASSWORD = $DbPassword
& psql -w -h $DbHost -p $DbPort -U $DbUser -d postgres -tAc "select 1" *> $null
if ($LASTEXITCODE -ne 0) {
    $secure = Read-Host "Password for PostgreSQL user '$DbUser'" -AsSecureString
    $DbPassword = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
    $env:PGPASSWORD = $DbPassword
    & psql -w -h $DbHost -p $DbPort -U $DbUser -d postgres -tAc "select 1" *> $null
    if ($LASTEXITCODE -ne 0) { Fail "Cannot connect to PostgreSQL at ${DbHost}:${DbPort} as '$DbUser'." }
}
Info "connected"

Step "Database '$DbName'"
$exists = & psql -w -h $DbHost -p $DbPort -U $DbUser -d postgres -tAc "select 1 from pg_database where datname='$DbName'"
if ("$exists".Trim() -ne "1") {
    & createdb -w -h $DbHost -p $DbPort -U $DbUser $DbName
    if ($LASTEXITCODE -ne 0) { Fail "Could not create database '$DbName'." }
    Info "created"
} else {
    Info "already exists"
}

Step "Applying migrations"
$connectionString = "Host=$DbHost;Port=$DbPort;Database=$DbName;Username=$DbUser"
if ($DbPassword) { $connectionString += ";Password=$DbPassword" }
$env:ConnectionStrings__Default = $connectionString

# Detect a running API before migrating: `dotnet ef` rebuilds the project, and the
# running server locks Stockbook.Api.dll, so the build - and therefore the migration -
# would fail on the second run.
$alreadyListening = $null -ne (Get-NetTCPConnection -State Listen -LocalPort $ApiPort -ErrorAction SilentlyContinue)
$apiAlreadyUp = $false
if ($alreadyListening) {
    try {
        $apiAlreadyUp = (Invoke-RestMethod "$base/health" -TimeoutSec 2).status -eq "ok"
    } catch { $apiAlreadyUp = $false }
}

if ($apiAlreadyUp) {
    Info "API already running on $ApiPort - skipping migrations (stop it and re-run to apply new ones)"
} else {
    Push-Location (Join-Path $root "backend")
    try {
        & dotnet ef database update -p src/Stockbook.Infrastructure -s src/Stockbook.Api
        if ($LASTEXITCODE -ne 0) { Fail "Migrations failed. See the output above." }
    } finally {
        Pop-Location
    }
    Info "schema up to date"
}

Step "Starting the API on port $ApiPort"
if ($apiAlreadyUp) {
    Info "already running on $ApiPort - reusing it"
} elseif ($alreadyListening) {
    Fail "port $ApiPort is in use, but it is not Stockbook (no healthy /health response)."
} else {
    $env:ASPNETCORE_ENVIRONMENT = "Development"
    $env:ASPNETCORE_URLS = $base
    # --no-launch-profile matters: launchSettings.json hardcodes port 5264 and would
    # silently beat ASPNETCORE_URLS, leaving the health check polling the wrong port.
    $command = "`$host.UI.RawUI.WindowTitle = 'Stockbook API'; dotnet run --project '$project' --no-launch-profile --urls '$base'"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $command | Out-Null
}

$healthy = $false
for ($i = 0; $i -lt 45; $i++) {
    try {
        $health = Invoke-RestMethod "$base/health" -TimeoutSec 2
        if ($health.status -eq "ok") { $healthy = $true; break }
    } catch { }
    Start-Sleep -Seconds 2
}
if (-not $healthy) { Fail "The API did not answer on $base/health. Check the 'Stockbook API' window for errors." }
Info "healthy"

$headers = @{ "X-Business-Id" = $businessId }
function Post($path, $body) {
    Invoke-RestMethod -Method Post -Uri "$base$path" -Headers $headers `
        -ContentType "application/json" -Body ($body | ConvertTo-Json -Depth 8)
}

if (-not $NoSeed) {
    # PowerShell 5.1 turns an empty JSON array into $null, and @($null).Count is 1,
    # so the null check has to come first or seeding is skipped on an empty database.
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
& psql -w -h $DbHost -p $DbPort -U $DbUser -d $DbName -f $sqlFile
Remove-Item $sqlFile -ErrorAction SilentlyContinue

Step "Open this"
Write-Host "   Swagger:   $base/swagger" -ForegroundColor Green
Write-Host "   Tenant:    X-Business-Id: $businessId" -ForegroundColor Green
Write-Host "   Health:    $base/health" -ForegroundColor Green
Write-Host ""
Write-Host "   In Swagger: click Authorize, paste the tenant id, then try POST /api/invoices."
Write-Host "   The API runs in the 'Stockbook API' window; close it to stop the server."

if (-not $NoBrowser) { Start-Process "$base/swagger" | Out-Null }
