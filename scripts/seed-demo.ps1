#requires -Version 5.1
<#
.SYNOPSIS
  Seeds the local development API with the construction-materials demo catalogue.

.DESCRIPTION
  Run .\scripts\reset-dev.ps1 -NoSeed first. This script uses only the local dev API
  and never touches the database directly.

  It reads docs/demo/construction-products-am.csv as UTF-8 and:
    1. creates every product whose code is not already present (name, SKU, base unit,
       reorder level and optional selling unit with its factor);
    2. posts one opening delivery, DEMO-OPEN-1, with the sample cost and selling price
       from the CSV, in the CSV's price_unit;
    3. posts a second delivery, DEMO-OPEN-2, for about 20 popular products at a cost
       6% higher than the first delivery;
    4. creates eight demo customers, three receiving accounts and three staff users;
    5. generates a deterministic 45 days of sales and customer repayments as the Owner,
       using backdated invoice and payment dates.

  The history is weighted toward cement, rebar, sand, gravel, blocks and tiles. It
  simulates stock in memory and never asks the API for more than is on hand, so a
  depleted product is skipped instead of rejected. About 55% of sales are cash, 20%
  are bank or mobile money with an account and reference, and 25% are credit. Most
  credit invoices are repaid after 5 to 25 days; two customers deliberately keep old
  unpaid credit so the dashboard shows overdue amounts in red.

  The demo keeps three deliberate warnings before the history starts:
    CEM-01 at 60% of its reorder level (Low)
    STL-10 at 70% of its reorder level (Low)
    DOR-04 with no stock at all (Out)

  Safe to re-run: existing product codes, DEMO-OPEN references, customer names, account
  names and staff emails are skipped. When more than 30 invoices already exist the
  history phase is skipped unless -Force is passed. Refuses to run unless the API base
  is localhost. Exits 1 when any product, receipt, customer, account, user, invoice or
  payment fails.

.EXAMPLE
  .\scripts\seed-demo.ps1

.EXAMPLE
  .\scripts\seed-demo.ps1 -Force

.EXAMPLE
  .\scripts\seed-demo.ps1 -ApiBaseUrl http://127.0.0.1:5199
#>
param(
    [string]$ApiBaseUrl = $env:API_BASE_URL,
    [int]$ApiPort = 5199,
    [string]$CsvPath = "",
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

$base = if ([string]::IsNullOrWhiteSpace($ApiBaseUrl)) {
    "http://localhost:$ApiPort"
} else {
    $ApiBaseUrl.Trim().TrimEnd("/")
}

# Same local-only guard as scripts/verify-profit.ps1.
$baseUri = $null
$validBase = [Uri]::TryCreate($base, [UriKind]::Absolute, [ref]$baseUri)
$hostName = if ($validBase) { $baseUri.Host.Trim("[", "]").ToLowerInvariant() } else { "" }
$localHosts = @("localhost", "127.0.0.1", "::1")

if (-not $validBase -or
    $baseUri.Scheme -notin @("http", "https") -or
    $localHosts -notcontains $hostName) {
    Write-Host "Refusing to run: API base '$base' is not localhost." -ForegroundColor Red
    Write-Host "Use -ApiBaseUrl http://localhost:<port> or unset API_BASE_URL." -ForegroundColor Red
    exit 1
}

if ([string]::IsNullOrWhiteSpace($CsvPath)) {
    $CsvPath = Join-Path $root "docs\demo\construction-products-am.csv"
} elseif (-not [IO.Path]::IsPathRooted($CsvPath)) {
    $CsvPath = Join-Path $root $CsvPath
}
$CsvPath = [IO.Path]::GetFullPath($CsvPath)

$ownerEmail = "owner@dev.local"
$ownerPassword = "Dev-Password-123!"
$staffPassword = "Dev-Password-123!"
$openRef = "DEMO-OPEN-1"
$restockRef = "DEMO-OPEN-2"
$openSupplier = "Demo opening stock"
$restockSupplier = "Demo restock"
$historyDays = 45
$historySeed = 20261121

# Amharic business names with plausible Ethiopian mobile numbers. Five customers get
# a credit limit; the other three are walk-in / cash customers.
$demoCustomers = @(
    @{ Name = "ጸሐይ የግንባታ ቁሳቁሶች"; Phone = "+251 91 234 5678"; CreditLimit = [decimal]250000 },
    @{ Name = "አበበ ተስፋዬ ኮንስትራክሽን"; Phone = "+251 92 345 6789"; CreditLimit = [decimal]150000 },
    @{ Name = "ነፃነት ኮንስትራክሽን ህንጻ"; Phone = "+251 93 456 7890"; CreditLimit = [decimal]300000 },
    @{ Name = "ሐዲስ ቤት ግንባታ"; Phone = "+251 94 567 8901"; CreditLimit = [decimal]200000 },
    @{ Name = "ዓለም ሰላም ቁሳቁስ አቅራቢ"; Phone = "+251 91 678 9012"; CreditLimit = [decimal]100000 },
    @{ Name = "ምስጋና የግንባታ ሱቅ"; Phone = "+251 92 789 0123"; CreditLimit = $null },
    @{ Name = "አዲስ ሪል እስቴት"; Phone = "+251 93 890 1234"; CreditLimit = [decimal]500000 },
    @{ Name = "ጓደኛ ቤት አቅራቢ"; Phone = "+251 94 901 2345"; CreditLimit = $null }
)

$demoAccounts = @(
    @{ Name = "Bank A"; Number = "1000123456789"; Holder = "Stockbook Demo Trading"; Type = "Bank" },
    @{ Name = "Bank B"; Number = "2000987654321"; Holder = "Stockbook Demo Trading"; Type = "Bank" },
    @{ Name = "Mobile wallet"; Number = "0911223344"; Holder = "Stockbook Demo Trading"; Type = "MobileMoney" }
)

$demoStaff = @(
    @{ Email = "sales@dev.local"; DisplayName = "ሳሌም ተክሉ"; Role = "Sales" },
    @{ Email = "warehouse@dev.local"; DisplayName = "ዳዊት መንግስቱ"; Role = "Warehouse" },
    @{ Email = "accountant@dev.local"; DisplayName = "ሙሉነሽ አለሙ"; Role = "Accountant" }
)

# CEM-01 and STL-10 are deliberately left out so their Low warnings survive the
# second delivery. DOR-04 is the Out-of-stock example and never receives stock.
$popularCodes = @(
    "CEM-02", "CEM-03", "CEM-04",
    "AGG-01", "AGG-02",
    "STL-08", "STL-12", "STL-16",
    "TIL-01", "TIL-02", "TIL-03", "TIL-04",
    "PNT-01", "PNT-02", "PNT-03", "PNT-04",
    "ROF-01", "PLB-01", "TMB-01", "HDW-01"
)

$script:created = 0
$script:skipped = 0
$script:receiptsSaved = 0
$script:receivedLines = 0
$script:failures = New-Object System.Collections.ArrayList
$script:customersCreated = 0
$script:accountsCreated = 0
$script:usersCreated = 0
$script:historyInvoices = 0
$script:historySales = [decimal]0
$script:historyPayments = 0
$script:historyPaymentsTotal = [decimal]0
$script:last30Sales = [decimal]0
$script:profitRevenue = [decimal]0
$script:customersOwing = 0
$script:overdueTotal = [decimal]0
$script:random = $null

function Section($message) {
    Write-Host ""
    Write-Host "== $message" -ForegroundColor Cyan
}

function Add-Failure($message) {
    [void]$script:failures.Add($message)
    Write-Host "FAIL  $message" -ForegroundColor Red
}

function Invoke-Api {
    param(
        [string]$Method,
        [string]$Path,
        $Body,
        [string]$Token
    )

    $headers = @{ Accept = "application/json" }
    if ($Token) { $headers.Authorization = "Bearer $Token" }

    $request = @{
        Method = $Method
        Uri = "$base$Path"
        Headers = $headers
        UseBasicParsing = $true
        TimeoutSec = 60
    }

    if ($null -ne $Body) {
        $json = $Body | ConvertTo-Json -Depth 12
        # Windows PowerShell 5.1 would mangle Amharic if the string were sent as the
        # body directly. UTF-8 bytes plus the charset keep the names intact.
        $request.ContentType = "application/json; charset=utf-8"
        $request.Body = [System.Text.Encoding]::UTF8.GetBytes($json)
    }

    try {
        $response = Invoke-WebRequest @request
        $text = [string]$response.Content
        $parsed = $null
        if (-not [string]::IsNullOrWhiteSpace($text)) {
            $parsed = $text | ConvertFrom-Json
        }
        return [pscustomobject]@{
            Status = [int]$response.StatusCode
            Body = $parsed
            Text = $text
        }
    } catch {
        $status = 0
        $errorText = $null
        if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
            $status = [int]$_.Exception.Response.StatusCode
        }
        if ($_.ErrorDetails -and $_.ErrorDetails.Message) {
            $errorText = [string]$_.ErrorDetails.Message
        }
        if (-not $errorText -and $_.Exception.Response) {
            try {
                $stream = $_.Exception.Response.GetResponseStream()
                if ($stream) {
                    $reader = New-Object System.IO.StreamReader -ArgumentList @($stream, [System.Text.Encoding]::UTF8)
                    $errorText = $reader.ReadToEnd()
                    $reader.Dispose()
                }
            } catch { }
        }

        $parsed = $null
        if (-not [string]::IsNullOrWhiteSpace($errorText)) {
            try { $parsed = $errorText | ConvertFrom-Json } catch { }
        }

        return [pscustomobject]@{
            Status = $status
            Body = $parsed
            Text = $errorText
        }
    }
}

function Get-ApiFailureMessage($response) {
    $parts = @()
    if ($response.Body -and $response.Body.code) { $parts += [string]$response.Body.code }
    if ($response.Body -and $response.Body.message) { $parts += [string]$response.Body.message }
    if ($parts.Count -eq 0 -and -not [string]::IsNullOrWhiteSpace($response.Text)) {
        $text = $response.Text.Trim()
        if ($text.Length -gt 300) { $text = $text.Substring(0, 300) + "..." }
        $parts += $text
    }
    if ($parts.Count -eq 0) { $parts += "HTTP $($response.Status)" }
    return ($parts -join ": ")
}

function ConvertTo-Decimal {
    param(
        [string]$Text,
        [string]$Field,
        [string]$Code
    )

    $value = [decimal]0
    if (-not [decimal]::TryParse(
            $Text,
            [Globalization.NumberStyles]::Number,
            [Globalization.CultureInfo]::InvariantCulture,
            [ref]$value)) {
        throw "Product $Code has an invalid $Field value '$Text'."
    }
    return $value
}

function Get-DeterministicFactor([string]$Code) {
    # Stable per-code factor in 3..6, so re-runs calculate the same opening quantity.
    $hash = 0
    foreach ($character in $Code.ToUpperInvariant().ToCharArray()) {
        $hash = (($hash * 31) + [int]$character) % 4
    }
    return [decimal](3 + $hash)
}

function Get-OpeningQuantity($Product) {
    $code = $Product.Code.ToUpperInvariant()
    switch ($code) {
        "CEM-01" { $baseQuantity = $Product.ReorderLevel * [decimal]0.6 }
        "STL-10" { $baseQuantity = $Product.ReorderLevel * [decimal]0.7 }
        "DOR-04" { return [decimal]0 }
        default {
            $baseQuantity = $Product.ReorderLevel * (Get-DeterministicFactor $Product.Code)
        }
    }

    return [Math]::Ceiling($baseQuantity / $Product.PriceFactor)
}

function Get-ReceiptedKeys {
    $response = Invoke-Api "GET" "/api/stock/movements?type=Received&limit=500" $null $owner
    if ($response.Status -ne 200) {
        throw "Could not read stock movements ($(Get-ApiFailureMessage $response))."
    }

    $keys = @{}
    $rows = @()
    if ($response.Body -and $response.Body.movements) {
        $rows = @($response.Body.movements)
    }
    foreach ($row in $rows) {
        if ($row.documentRef -and $row.itemId) {
            $keys["$($row.documentRef)|$($row.itemId)"] = $true
        }
    }
    return $keys
}

# --- deterministic history helpers -----------------------------------------

function ConvertTo-UtcIso([DateTime]$LocalTime) {
    # Addis Ababa is UTC+3 all year. Sending an explicit Z keeps the API from
    # treating the wall-clock value as UTC.
    return $LocalTime.AddHours(-3).ToString("yyyy-MM-ddTHH:mm:ssZ")
}

function Get-RandomInt([int]$Minimum, [int]$MaximumExclusive) {
    return $script:random.Next($Minimum, $MaximumExclusive)
}

function Get-RandomDecimal([decimal]$Minimum, [decimal]$Maximum) {
    return $Minimum + ([decimal]$script:random.NextDouble() * ($Maximum - $Minimum))
}

function Get-HistoryWeight([string]$Code) {
    switch ($Code.ToUpperInvariant()) {
        "CEM-01" { return 12 }
        "CEM-02" { return 8 }
        "CEM-03" { return 8 }
        "CEM-04" { return 3 }
        "AGG-01" { return 10 }
        "AGG-02" { return 9 }
        "STL-08" { return 7 }
        "STL-10" { return 3 }
        "STL-12" { return 8 }
        "STL-16" { return 5 }
        "STL-20" { return 2 }
        "STL-21" { return 2 }
        "STL-22" { return 2 }
        "STL-23" { return 2 }
        "TIL-01" { return 7 }
        "TIL-02" { return 4 }
        "TIL-03" { return 5 }
        "TIL-04" { return 4 }
        "ROF-01" { return 3 }
        "PNT-01" { return 3 }
        "PNT-04" { return 2 }
        "PLB-01" { return 2 }
        "TMB-01" { return 2 }
        "HDW-01" { return 2 }
        default { return 1 }
    }
}

function Get-HistoryQuantityRange([string]$Code) {
    switch ($Code.ToUpperInvariant()) {
        "CEM-01" { return @{ Min = [decimal]3; Max = [decimal]20 } }
        "CEM-02" { return @{ Min = [decimal]50; Max = [decimal]400 } }
        "CEM-03" { return @{ Min = [decimal]40; Max = [decimal]320 } }
        "CEM-04" { return @{ Min = [decimal]20; Max = [decimal]120 } }
        "AGG-01" { return @{ Min = [decimal]1; Max = [decimal]7 } }
        "AGG-02" { return @{ Min = [decimal]1; Max = [decimal]6 } }
        "STL-08" { return @{ Min = [decimal]20; Max = [decimal]120 } }
        "STL-10" { return @{ Min = [decimal]2; Max = [decimal]12 } }
        "STL-12" { return @{ Min = [decimal]20; Max = [decimal]100 } }
        "STL-16" { return @{ Min = [decimal]15; Max = [decimal]80 } }
        "STL-20" { return @{ Min = [decimal]2; Max = [decimal]15 } }
        "STL-21" { return @{ Min = [decimal]2; Max = [decimal]12 } }
        "STL-22" { return @{ Min = [decimal]2; Max = [decimal]12 } }
        "STL-23" { return @{ Min = [decimal]2; Max = [decimal]12 } }
        "TIL-01" { return @{ Min = [decimal]3; Max = [decimal]30 } }
        "TIL-02" { return @{ Min = [decimal]2; Max = [decimal]20 } }
        "TIL-03" { return @{ Min = [decimal]1; Max = [decimal]8 } }
        "TIL-04" { return @{ Min = [decimal]5; Max = [decimal]40 } }
        "ROF-01" { return @{ Min = [decimal]1; Max = [decimal]10 } }
        "TMB-01" { return @{ Min = [decimal]1; Max = [decimal]6 } }
        "TMB-02" { return @{ Min = [decimal]1; Max = [decimal]3 } }
        "PLB-06" { return @{ Min = [decimal]1; Max = [decimal]2 } }
        "DOR-01" { return @{ Min = [decimal]1; Max = [decimal]2 } }
        "DOR-02" { return @{ Min = [decimal]1; Max = [decimal]2 } }
        "DOR-03" { return @{ Min = [decimal]1; Max = [decimal]3 } }
        "DOR-04" { return @{ Min = [decimal]1; Max = [decimal]2 } }
        "HDW-01" { return @{ Min = [decimal]1; Max = [decimal]5 } }
        "TLS-01" { return @{ Min = [decimal]1; Max = [decimal]3 } }
        "TLS-02" { return @{ Min = [decimal]1; Max = [decimal]4 } }
        "TLS-03" { return @{ Min = [decimal]1; Max = [decimal]5 } }
        "PNT-01" { return @{ Min = [decimal]1; Max = [decimal]6 } }
        "PNT-02" { return @{ Min = [decimal]1; Max = [decimal]6 } }
        "PNT-03" { return @{ Min = [decimal]1; Max = [decimal]6 } }
        "PNT-04" { return @{ Min = [decimal]1; Max = [decimal]8 } }
        default { return @{ Min = [decimal]1; Max = [decimal]8 } }
    }
}

function Select-WeightedProduct($Products) {
    $total = [decimal]0
    foreach ($product in $Products) {
        $total += [decimal]$product.Weight
    }
    if ($total -le 0) { return $null }

    $roll = [decimal]$script:random.NextDouble() * $total
    foreach ($product in $Products) {
        $roll -= [decimal]$product.Weight
        if ($roll -le 0) { return $product }
    }
    return $Products[$Products.Count - 1]
}

function New-SaleQuantity($Product, [decimal]$Available) {
    if ($Available -lt 1) { return $null }

    # Keep the two deliberate S1 warnings alive: leave enough CEM-01 and STL-10 on
    # hand that they stay Low instead of turning Out after 45 days of sales.
    if ($Product.Code -eq "CEM-01") {
        $Available -= [decimal]100
    } elseif ($Product.Code -eq "STL-10") {
        $Available -= [decimal]50
    }
    if ($Available -lt 1) { return $null }

    $range = Get-HistoryQuantityRange $Product.Code
    $target = Get-RandomDecimal $range.Min $range.Max

    $unitName = $Product.BaseUnit
    $factor = [decimal]1
    if ($Product.SellingUnit -and $Product.SellingFactor -gt 0 -and
        (Get-RandomInt 0 100) -lt 35) {
        $unitName = $Product.SellingUnit
        $factor = [decimal]$Product.SellingFactor
    }

    $quantity = [Math]::Round($target / $factor, 0, [MidpointRounding]::AwayFromZero)
    if ($quantity -lt 1) { $quantity = [decimal]1 }

    $maxByStock = [Math]::Floor($Available / $factor)
    if ($maxByStock -lt 1) {
        # The selling unit is larger than what is left; fall back to the base unit.
        $unitName = $Product.BaseUnit
        $factor = [decimal]1
        $quantity = [Math]::Round($target, 0, [MidpointRounding]::AwayFromZero)
        if ($quantity -lt 1) { $quantity = [decimal]1 }
        $maxByStock = [Math]::Floor($Available)
        if ($maxByStock -lt 1) { return $null }
    }

    if ($quantity -gt $maxByStock) { $quantity = $maxByStock }
    $baseQuantity = $quantity * $factor
    if ($baseQuantity -gt $Available) {
        $quantity = [Math]::Floor($Available / $factor)
        if ($quantity -lt 1) { return $null }
        $baseQuantity = $quantity * $factor
    }

    return [pscustomobject]@{
        Unit = $unitName
        Quantity = $quantity
        Factor = $factor
        BaseQuantity = $baseQuantity
        UnitPrice = [Math]::Round($Product.PriceBase * $factor, 2, [MidpointRounding]::AwayFromZero)
    }
}

# --- end history helpers ---------------------------------------------------

Section "Health and owner login"
Write-Host "   API: $base"
Write-Host "   CSV: $CsvPath"

$health = Invoke-Api "GET" "/health" $null $null
if ($health.Status -ne 200 -or $health.Body.status -ne "ok") {
    Write-Host "ERROR: The API is not healthy on $base." -ForegroundColor Red
    Write-Host "Run .\scripts\reset-dev.ps1 first." -ForegroundColor Red
    exit 1
}

$login = Invoke-Api "POST" "/api/auth/login" @{
    email = $ownerEmail
    password = $ownerPassword
} $null
if ($login.Status -ne 200 -or -not $login.Body.token) {
    Write-Host "ERROR: Login failed for $ownerEmail (status $($login.Status))." -ForegroundColor Red
    exit 1
}
$owner = [string]$login.Body.token
Write-Host "   Logged in as $ownerEmail" -ForegroundColor Green

Section "Existing invoices"
$invoiceProbe = Invoke-Api "GET" "/api/invoices?limit=31" $null $owner
if ($invoiceProbe.Status -ne 200) {
    Write-Host "ERROR: Could not read invoices ($(Get-ApiFailureMessage $invoiceProbe))." -ForegroundColor Red
    exit 1
}
$existingInvoiceCount = @($invoiceProbe.Body).Count
$hasAnyInvoices = $existingInvoiceCount -gt 0
$historyAlreadySeeded = $existingInvoiceCount -gt 30
Write-Host ("   {0} invoice(s) visible{1}" -f
    $existingInvoiceCount,
    $(if ($historyAlreadySeeded) { " (history already present)" } else { "" }))

if (-not (Test-Path -LiteralPath $CsvPath -PathType Leaf)) {
    Write-Host "ERROR: Demo CSV not found: $CsvPath" -ForegroundColor Red
    exit 1
}

Section "Reading the demo CSV"
$rawRows = @(Import-Csv -LiteralPath $CsvPath -Encoding UTF8)
if ($rawRows.Count -eq 0) {
    Write-Host "ERROR: The demo CSV has no rows: $CsvPath" -ForegroundColor Red
    exit 1
}

$products = New-Object System.Collections.ArrayList
$seenCodes = @{}

for ($index = 0; $index -lt $rawRows.Count; $index++) {
    $row = $rawRows[$index]
    $lineNumber = $index + 2
    $code = ([string]$row.code).Trim()

    try {
        if ([string]::IsNullOrWhiteSpace($code)) {
            throw "Row $lineNumber has no code."
        }
        $codeKey = $code.ToUpperInvariant()
        if ($seenCodes.ContainsKey($codeKey)) {
            throw "Duplicate code '$code' in the CSV."
        }

        $nameAm = ([string]$row.name_am).Trim()
        $nameEn = ([string]$row.name_en).Trim()
        $baseUnit = ([string]$row.base_unit).Trim()
        $sellingUnit = ([string]$row.selling_unit).Trim()
        $priceUnit = ([string]$row.price_unit).Trim()

        if ([string]::IsNullOrWhiteSpace($nameAm)) { throw "Product $code has no name_am." }
        if ([string]::IsNullOrWhiteSpace($baseUnit)) { throw "Product $code has no base_unit." }
        if ([string]::IsNullOrWhiteSpace($priceUnit)) { throw "Product $code has no price_unit." }

        $reorderLevel = ConvertTo-Decimal ([string]$row.reorder_level_base) "reorder_level_base" $code
        if ($reorderLevel -lt 0) { throw "Product $code has a negative reorder level." }

        $sellingFactor = $null
        if (-not [string]::IsNullOrWhiteSpace($sellingUnit)) {
            $sellingFactor = ConvertTo-Decimal ([string]$row.selling_unit_factor_to_base) "selling_unit_factor_to_base" $code
            if ($sellingFactor -le 0) {
                throw "Product $code has a non-positive selling-unit factor."
            }
        }

        $priceFactor = [decimal]1
        if ([string]::Equals($priceUnit, $baseUnit, [StringComparison]::OrdinalIgnoreCase)) {
            $priceFactor = [decimal]1
        } elseif ($sellingUnit -and
                  [string]::Equals($priceUnit, $sellingUnit, [StringComparison]::OrdinalIgnoreCase)) {
            $priceFactor = $sellingFactor
        } else {
            throw "Product $code's price_unit '$priceUnit' is neither its base unit nor its selling unit."
        }

        $sampleCost = ConvertTo-Decimal ([string]$row.sample_cost) "sample_cost" $code
        $samplePrice = ConvertTo-Decimal ([string]$row.sample_price) "sample_price" $code
        if ($sampleCost -lt 0) { throw "Product $code has a negative sample cost." }
        if ($samplePrice -lt 0) { throw "Product $code has a negative sample price." }

        $seenCodes[$codeKey] = $true
        [void]$products.Add([pscustomobject]@{
            Code = $code
            NameAm = $nameAm
            NameEn = $nameEn
            BaseUnit = $baseUnit
            SellingUnit = $sellingUnit
            SellingFactor = $sellingFactor
            ReorderLevel = $reorderLevel
            PriceUnit = $priceUnit
            PriceFactor = $priceFactor
            SampleCost = $sampleCost
            SamplePrice = $samplePrice
            ItemId = $null
            Created = $false
        })
    } catch {
        Add-Failure "CSV line $lineNumber ($code): $($_.Exception.Message)"
    }
}

Write-Host "   $($products.Count) valid product rows" -ForegroundColor Green

Section "Existing products and deliveries"
$itemsResponse = Invoke-Api "GET" "/api/items" $null $owner
if ($itemsResponse.Status -ne 200) {
    Write-Host "ERROR: Could not read products ($(Get-ApiFailureMessage $itemsResponse))." -ForegroundColor Red
    exit 1
}

$itemsByCode = @{}
foreach ($item in @($itemsResponse.Body)) {
    if ($item.sku) {
        $itemsByCode[([string]$item.sku).ToUpperInvariant()] = $item
    }
}

try {
    $receiptedKeys = Get-ReceiptedKeys
} catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

Section "Creating products"
foreach ($product in $products) {
    $codeKey = $product.Code.ToUpperInvariant()
    if ($itemsByCode.ContainsKey($codeKey)) {
        $existing = $itemsByCode[$codeKey]
        $product.ItemId = [string]$existing.id
        $product.Created = $false
        $script:skipped++
        Write-Host ("   skip  {0}  {1}" -f $product.Code, $product.NameEn)
        continue
    }

    $conversions = @()
    if (-not [string]::IsNullOrWhiteSpace($product.SellingUnit)) {
        $conversions = @(@{
            unitName = $product.SellingUnit
            factorToBase = $product.SellingFactor
        })
    }

    $response = Invoke-Api "POST" "/api/items" @{
        name = $product.NameAm
        sku = $product.Code
        baseUnit = $product.BaseUnit
        reorderLevel = $product.ReorderLevel
        conversions = $conversions
    } $owner

    if ($response.Status -ne 201 -or -not $response.Body.id) {
        Add-Failure ("Product {0} was not created (status {1}): {2}" -f
            $product.Code, $response.Status, (Get-ApiFailureMessage $response))
        continue
    }

    $product.ItemId = [string]$response.Body.id
    $product.Created = $true
    $script:created++
    Write-Host ("   create {0}  {1}" -f $product.Code, $product.NameEn) -ForegroundColor Green
}

Section "Opening delivery $openRef"
$openLines = New-Object System.Collections.ArrayList
foreach ($product in $products) {
    if (-not $product.ItemId) { continue }
    if ($product.Code.ToUpperInvariant() -eq "DOR-04") { continue }

    $receiptKey = "$openRef|$($product.ItemId)"
    if ($receiptedKeys.ContainsKey($receiptKey)) { continue }

    $quantity = Get-OpeningQuantity $product
    if ($quantity -le 0) {
        Add-Failure "Product $($product.Code) calculated a non-positive opening quantity."
        continue
    }

    [void]$openLines.Add(@{
        itemId = $product.ItemId
        quantity = $quantity
        unit = $product.PriceUnit
        unitCost = $product.SampleCost
        sellingPrice = $product.SamplePrice
        updatePrice = $true
    })
}

if ($openLines.Count -eq 0) {
    Write-Host "   already saved; nothing to receive" -ForegroundColor Yellow
} else {
    $response = Invoke-Api "POST" "/api/stock/receipts" @{
        supplierName = $openSupplier
        documentRef = $openRef
        lines = @($openLines)
    } $owner

    if ($response.Status -ne 201) {
        Add-Failure ("Opening delivery was not saved (status {0}): {1}" -f
            $response.Status, (Get-ApiFailureMessage $response))
    } else {
        $script:receiptsSaved++
        $script:receivedLines += $openLines.Count
        Write-Host ("   saved {0} lines" -f $openLines.Count) -ForegroundColor Green
    }
}

Section "Popular restock delivery $restockRef"
$restockLines = New-Object System.Collections.ArrayList
foreach ($product in $products) {
    if (-not $product.ItemId) { continue }
    if ($popularCodes -notcontains $product.Code) { continue }
    if ($product.Code.ToUpperInvariant() -in @("CEM-01", "STL-10", "DOR-04")) { continue }

    $receiptKey = "$restockRef|$($product.ItemId)"
    if ($receiptedKeys.ContainsKey($receiptKey)) { continue }

    $baseQuantity = $product.ReorderLevel * [decimal]1.5
    $quantity = [Math]::Ceiling($baseQuantity / $product.PriceFactor)
    if ($quantity -le 0) {
        Add-Failure "Product $($product.Code) calculated a non-positive restock quantity."
        continue
    }

    [void]$restockLines.Add(@{
        itemId = $product.ItemId
        quantity = $quantity
        unit = $product.PriceUnit
        unitCost = [Math]::Round($product.SampleCost * [decimal]1.06, 4, [MidpointRounding]::AwayFromZero)
        sellingPrice = $null
        updatePrice = $false
    })
}

if ($restockLines.Count -eq 0) {
    Write-Host "   already saved; nothing to receive" -ForegroundColor Yellow
} else {
    $response = Invoke-Api "POST" "/api/stock/receipts" @{
        supplierName = $restockSupplier
        documentRef = $restockRef
        lines = @($restockLines)
    } $owner

    if ($response.Status -ne 201) {
        Add-Failure ("Popular restock delivery was not saved (status {0}): {1}" -f
            $response.Status, (Get-ApiFailureMessage $response))
    } else {
        $script:receiptsSaved++
        $script:receivedLines += $restockLines.Count
        Write-Host ("   saved {0} lines" -f $restockLines.Count) -ForegroundColor Green
    }
}

Section "Demo warning checks"
$finalItemsResponse = Invoke-Api "GET" "/api/items" $null $owner
if ($finalItemsResponse.Status -ne 200) {
    Add-Failure "Could not verify demo warnings ($(Get-ApiFailureMessage $finalItemsResponse))."
} else {
    $finalItemsByCode = @{}
    foreach ($item in @($finalItemsResponse.Body)) {
        if ($item.sku) {
            $finalItemsByCode[([string]$item.sku).ToUpperInvariant()] = $item
        }
    }

    $expectedWarnings = @(
        @{ Code = "CEM-01"; Balance = 1200; Kind = "Low" },
        @{ Code = "STL-10"; Balance = 560; Kind = "Low" },
        @{ Code = "DOR-04"; Balance = 0; Kind = "Out" }
    )

    # On a clean database the opening balances must be exact. Once sales exist the
    # balances have moved, so only the warning state is checked (CEM-01 and STL-10
    # stay Low, DOR-04 stays Out).
    $checkExactBalances = -not $hasAnyInvoices
    foreach ($expected in $expectedWarnings) {
        $item = $finalItemsByCode[$expected.Code]
        if (-not $item) {
            Add-Failure "Demo warning check: product $($expected.Code) is missing."
            continue
        }

        $balance = [double]$item.balance
        $isLow = [bool]$item.isLow
        $balanceMatches = [Math]::Abs($balance - [double]$expected.Balance) -le 0.0005
        $outMatches = $expected.Kind -ne "Out" -or $balance -eq 0
        if (($checkExactBalances -and (-not $balanceMatches -or -not $isLow)) -or
            (-not $checkExactBalances -and (-not $isLow -or -not $outMatches))) {
            Add-Failure ("Demo warning check: {0} expected {1} / Low, found balance {2} / isLow {3}." -f
                $expected.Code, $expected.Balance, $balance, $isLow)
        } else {
            Write-Host ("   {0}: balance {1}, {2}" -f
                $expected.Code, $balance, $expected.Kind) -ForegroundColor $(if ($expected.Kind -eq "Out") { "Yellow" } else { "DarkYellow" })
        }
    }
}

Section "Demo customers"
$customerRows = New-Object System.Collections.ArrayList

$customersResponse = Invoke-Api "GET" "/api/customers" $null $owner
if ($customersResponse.Status -ne 200) {
    Add-Failure "Could not read customers ($(Get-ApiFailureMessage $customersResponse))."
} else {
    $customerIdsByName = @{}
    foreach ($customer in @($customersResponse.Body)) {
        if ($customer.name) {
            $customerIdsByName[[string]$customer.name] = [string]$customer.id
        }
    }

    foreach ($definition in $demoCustomers) {
        $id = $null
        if ($customerIdsByName.ContainsKey($definition.Name)) {
            $id = $customerIdsByName[$definition.Name]
            Write-Host ("   skip  {0}" -f $definition.Name)
        } else {
            $body = @{
                name = $definition.Name
                phone = $definition.Phone
            }
            if ($null -ne $definition.CreditLimit) {
                $body.creditLimit = $definition.CreditLimit
            }

            $response = Invoke-Api "POST" "/api/customers" $body $owner
            if ($response.Status -ne 201 -or -not $response.Body.id) {
                Add-Failure ("Customer '{0}' was not created (status {1}): {2}" -f
                    $definition.Name, $response.Status, (Get-ApiFailureMessage $response))
            } else {
                $id = [string]$response.Body.id
                $customerIdsByName[$definition.Name] = $id
                $script:customersCreated++
                Write-Host ("   create {0}" -f $definition.Name) -ForegroundColor Green
            }
        }

        if ($id) {
            [void]$customerRows.Add([pscustomobject]@{
                Id = $id
                Name = $definition.Name
                CreditLimit = $definition.CreditLimit
            })
        }
    }
}

Section "Receiving accounts"
$accountRows = New-Object System.Collections.ArrayList
$accountsResponse = Invoke-Api "GET" "/api/accounts" $null $owner
if ($accountsResponse.Status -ne 200) {
    Add-Failure "Could not read receiving accounts ($(Get-ApiFailureMessage $accountsResponse))."
} else {
    $accountIdsByName = @{}
    foreach ($account in @($accountsResponse.Body)) {
        if ($account.name) {
            $accountIdsByName[[string]$account.name] = [string]$account.id
        }
    }

    foreach ($definition in $demoAccounts) {
        if ($accountIdsByName.ContainsKey($definition.Name)) {
            Write-Host ("   skip  {0}" -f $definition.Name)
            continue
        }

        $response = Invoke-Api "POST" "/api/accounts" @{
            name = $definition.Name
            accountNumber = $definition.Number
            holderName = $definition.Holder
            type = $definition.Type
        } $owner

        if ($response.Status -ne 201 -or -not $response.Body.id) {
            Add-Failure ("Receiving account '{0}' was not created (status {1}): {2}" -f
                $definition.Name, $response.Status, (Get-ApiFailureMessage $response))
        } else {
            $accountIdsByName[$definition.Name] = [string]$response.Body.id
            $script:accountsCreated++
            Write-Host ("   create {0}" -f $definition.Name) -ForegroundColor Green
        }
    }
}

# Re-read accounts so an inactive existing account is never used for a payment.
$accountsResponse = Invoke-Api "GET" "/api/accounts" $null $owner
if ($accountsResponse.Status -eq 200) {
    foreach ($account in @($accountsResponse.Body)) {
        if ($account.isActive -and $account.id) {
            [void]$accountRows.Add([pscustomobject]@{
                Id = [string]$account.id
                Name = [string]$account.name
                Type = [string]$account.type
            })
        }
    }
} else {
    Add-Failure "Could not re-read receiving accounts ($(Get-ApiFailureMessage $accountsResponse))."
}
$bankAccounts = @($accountRows | Where-Object { $_.Type -eq "Bank" })
$mobileAccounts = @($accountRows | Where-Object { $_.Type -eq "MobileMoney" })

Section "Demo staff users"
$usersResponse = Invoke-Api "GET" "/api/users" $null $owner
if ($usersResponse.Status -ne 200) {
    Add-Failure "Could not read users ($(Get-ApiFailureMessage $usersResponse))."
} else {
    $existingEmails = @{}
    foreach ($user in @($usersResponse.Body)) {
        if ($user.email) {
            $existingEmails[([string]$user.email).ToLowerInvariant()] = $true
        }
    }

    foreach ($staff in $demoStaff) {
        if ($existingEmails.ContainsKey($staff.Email.ToLowerInvariant())) {
            Write-Host ("   skip  {0} ({1})" -f $staff.Email, $staff.Role)
            continue
        }

        $response = Invoke-Api "POST" "/api/users" @{
            email = $staff.Email
            displayName = $staff.DisplayName
            password = $staffPassword
            role = $staff.Role
        } $owner

        if ($response.Status -ne 201 -or -not $response.Body.id) {
            Add-Failure ("User '{0}' was not created (status {1}): {2}" -f
                $staff.Email, $response.Status, (Get-ApiFailureMessage $response))
        } else {
            $script:usersCreated++
            Write-Host ("   create {0} ({1})" -f $staff.Email, $staff.Role) -ForegroundColor Green
        }
    }
}

$runHistory = (-not $historyAlreadySeeded) -or $Force
$nowLocal = (Get-Date).ToUniversalTime().AddHours(3)
$todayDate = $nowLocal.Date

if (-not $runHistory) {
    Section "Sales history"
    Write-Host ("   skipped: {0}+ invoice(s) already exist; pass -Force to add another run" -f
        $existingInvoiceCount) -ForegroundColor Yellow
} else {
    Section "Sales history"

    $stockResponse = Invoke-Api "GET" "/api/items" $null $owner
    if ($stockResponse.Status -ne 200) {
        Add-Failure "Could not read stock for the history ($(Get-ApiFailureMessage $stockResponse))."
    } else {
        $stockById = @{}
        foreach ($item in @($stockResponse.Body)) {
            if ($item.id) { $stockById[[string]$item.id] = $item }
        }

        $historyProducts = New-Object System.Collections.ArrayList
        $historyProductsById = @{}
        foreach ($product in $products) {
            if (-not $product.ItemId) { continue }
            if (-not $stockById.ContainsKey($product.ItemId)) { continue }

            $item = $stockById[$product.ItemId]
            $price = $null
            foreach ($itemPrice in @($item.prices)) {
                if ($itemPrice -and
                    [string]::Equals([string]$itemPrice.unitName, $product.PriceUnit,
                        [StringComparison]::OrdinalIgnoreCase)) {
                    $price = [decimal]$itemPrice.price
                    break
                }
            }
            if ($null -eq $price) { $price = $product.SamplePrice }

            $row = [pscustomobject]@{
                ItemId = $product.ItemId
                Code = $product.Code
                BaseUnit = $product.BaseUnit
                SellingUnit = $product.SellingUnit
                SellingFactor = $product.SellingFactor
                PriceBase = $price / $product.PriceFactor
                Weight = Get-HistoryWeight $product.Code
                Balance = [decimal]$item.balance
            }
            [void]$historyProducts.Add($row)
            $historyProductsById[$row.ItemId] = $row
        }

        $script:random = New-Object System.Random($historySeed)
        $firstDate = $todayDate.AddDays(-($historyDays - 1))

        $delinquentIds = @{}
        $forcedCreditByOffset = @{}
        if ($customerRows.Count -ge 2) {
            # These two keep old, completely unpaid credit. Excluding them from the
            # repayment loop keeps FIFO from clearing their oldest invoices.
            $delinquentIds[$customerRows[0].Id] = $true
            $delinquentIds[$customerRows[1].Id] = $true
            $forcedCreditByOffset[44] = $customerRows[0]
            $forcedCreditByOffset[38] = $customerRows[0]
            $forcedCreditByOffset[43] = $customerRows[1]
            $forcedCreditByOffset[36] = $customerRows[1]
        }
        $creditCustomers = @($customerRows | Where-Object {
            -not $delinquentIds.ContainsKey($_.Id)
        })

        $creditInvoices = New-Object System.Collections.ArrayList
        $saleReference = 0
        $daysWithSales = 0

        for ($offset = $historyDays - 1; $offset -ge 0; $offset--) {
            $day = $todayDate.AddDays(-$offset)
            $isSunday = $day.DayOfWeek -eq [DayOfWeek]::Sunday
            $invoicesToday = if ($isSunday) {
                Get-RandomInt 2 6
            } else {
                Get-RandomInt 4 11
            }
            $createdToday = 0

            for ($slot = 0; $slot -lt $invoicesToday; $slot++) {
                $issuedLocal = $day.AddHours((Get-RandomInt 8 19)).
                    AddMinutes((Get-RandomInt 0 60)).AddSeconds((Get-RandomInt 0 60))
                if ($offset -eq 0 -and $issuedLocal -gt $nowLocal.AddMinutes(-2)) {
                    $issuedLocal = $nowLocal.AddMinutes(-2).
                        AddSeconds(-1 * (Get-RandomInt 30 240))
                }
                if ($issuedLocal -gt $nowLocal) { continue }

                # ---- choose lines from simulated stock ----
                $lines = New-Object System.Collections.ArrayList
                $pending = @{}
                $usedIds = @{}
                $lineTarget = Get-RandomInt 1 5

                while ($lines.Count -lt $lineTarget) {
                    $available = New-Object System.Collections.ArrayList
                    foreach ($historyProduct in $historyProducts) {
                        if ($usedIds.ContainsKey($historyProduct.ItemId)) { continue }
                        $already = [decimal]0
                        if ($pending.ContainsKey($historyProduct.ItemId)) {
                            $already = [decimal]$pending[$historyProduct.ItemId]
                        }
                        if (($historyProduct.Balance - $already) -ge 1) {
                            [void]$available.Add($historyProduct)
                        }
                    }
                    if ($available.Count -eq 0) { break }

                    $historyProduct = Select-WeightedProduct $available
                    $already = [decimal]0
                    if ($pending.ContainsKey($historyProduct.ItemId)) {
                        $already = [decimal]$pending[$historyProduct.ItemId]
                    }
                    $sale = New-SaleQuantity $historyProduct ($historyProduct.Balance - $already)
                    if ($null -eq $sale) { break }

                    [void]$lines.Add(@{
                        itemId = $historyProduct.ItemId
                        unit = $sale.Unit
                        quantity = $sale.Quantity
                        unitPrice = $sale.UnitPrice
                    })
                    $usedIds[$historyProduct.ItemId] = $true
                    $pending[$historyProduct.ItemId] = $already + $sale.BaseQuantity
                }
                if ($lines.Count -eq 0) { continue }

                # ---- cash, bank/mobile, or credit ----
                $forcedCustomer = $null
                if ($slot -eq 0 -and $forcedCreditByOffset.ContainsKey($offset)) {
                    $forcedCustomer = $forcedCreditByOffset[$offset]
                }

                $type = "Cash"
                $paymentMethod = "Cash"
                $receivingAccountId = $null
                $paymentReference = $null
                $customerId = $null

                if ($forcedCustomer) {
                    $type = "Credit"
                    $customerId = $forcedCustomer.Id
                } else {
                    $roll = Get-RandomInt 0 100
                    if ($roll -lt 55) {
                        $type = "Cash"
                        $paymentMethod = "Cash"
                    } elseif ($roll -lt 75) {
                        $type = "Cash"
                        if ($bankAccounts.Count -gt 0 -and
                            ($mobileAccounts.Count -eq 0 -or (Get-RandomInt 0 100) -lt 60)) {
                            $paymentMethod = "BankTransfer"
                            $account = $bankAccounts[(Get-RandomInt 0 $bankAccounts.Count)]
                            $receivingAccountId = $account.Id
                            $saleReference++
                            $paymentReference = "DEMO-BT-{0:D5}" -f $saleReference
                        } elseif ($mobileAccounts.Count -gt 0) {
                            $paymentMethod = "MobileMoney"
                            $account = $mobileAccounts[(Get-RandomInt 0 $mobileAccounts.Count)]
                            $receivingAccountId = $account.Id
                            $saleReference++
                            $paymentReference = "DEMO-MOB-{0:D5}" -f $saleReference
                        }
                    } else {
                        if ($creditCustomers.Count -gt 0) {
                            $type = "Credit"
                            $customer = $creditCustomers[(Get-RandomInt 0 $creditCustomers.Count)]
                            $customerId = $customer.Id
                        } else {
                            $type = "Cash"
                            $paymentMethod = "Cash"
                        }
                    }

                    if ($type -ne "Credit" -and $customerRows.Count -gt 0 -and
                        (Get-RandomInt 0 100) -lt 30) {
                        $customer = $customerRows[(Get-RandomInt 0 $customerRows.Count)]
                        $customerId = $customer.Id
                    }
                }

                $body = @{
                    type = $type
                    issuedAt = ConvertTo-UtcIso $issuedLocal
                    lines = @($lines)
                }
                if ($customerId) { $body.customerId = $customerId }
                if ($type -eq "Credit") {
                    $body.dueDate = ConvertTo-UtcIso ($issuedLocal.Date.AddDays(30).AddHours(17))
                } else {
                    $body.paymentMethod = $paymentMethod
                    if ($receivingAccountId) {
                        $body.receivingAccountId = $receivingAccountId
                        $body.paymentReference = $paymentReference
                    }
                }

                $response = Invoke-Api "POST" "/api/invoices" $body $owner
                if ($response.Status -ne 201 -or -not $response.Body.id) {
                    Add-Failure ("Invoice on {0} was not saved (status {1}): {2}" -f
                        $issuedLocal.ToString("yyyy-MM-dd"), $response.Status,
                        (Get-ApiFailureMessage $response))
                    continue
                }

                foreach ($itemId in $pending.Keys) {
                    $historyProductsById[$itemId].Balance =
                        [decimal]$historyProductsById[$itemId].Balance - [decimal]$pending[$itemId]
                }

                $total = [decimal]$response.Body.total
                $script:historyInvoices++
                $script:historySales += $total
                $createdToday++

                if ($type -eq "Credit") {
                    [void]$creditInvoices.Add([pscustomobject]@{
                        CustomerId = $customerId
                        LocalDate = $issuedLocal
                        Total = $total
                        Delinquent = $delinquentIds.ContainsKey($customerId)
                    })
                }
            }

            if ($createdToday -gt 0) { $daysWithSales++ }
        }

        Write-Host ("   {0} invoices on {1} business days ({2} to {3})" -f
            $script:historyInvoices, $daysWithSales,
            $firstDate.ToString("yyyy-MM-dd"), $todayDate.ToString("yyyy-MM-dd")) -ForegroundColor Green

        # ---- repayments: most credit invoices, 5 to 25 days later ----
        $paymentReference = 0
        foreach ($credit in $creditInvoices) {
            if ($credit.Delinquent) { continue }

            $ageDays = ($todayDate - $credit.LocalDate.Date).Days
            if ($ageDays -lt 5) { continue }

            # Invoices older than 30 days must not become accidental overdue debt.
            # Only the two deliberate delinquent customers keep old unpaid credit.
            $isOld = $ageDays -gt 30
            if (-not $isOld -and (Get-RandomInt 0 100) -lt 20) { continue }

            $paidLocal = $credit.LocalDate.Date.
                AddDays((Get-RandomInt 5 26)).
                AddHours((Get-RandomInt 9 18)).
                AddMinutes((Get-RandomInt 0 60))
            if ($paidLocal -gt $nowLocal) { continue }

            $amount = $credit.Total
            if (-not $isOld -and (Get-RandomInt 0 100) -lt 40) {
                $amount = [Math]::Round(
                    $credit.Total * (Get-RandomDecimal ([decimal]0.4) ([decimal]0.8)),
                    2, [MidpointRounding]::AwayFromZero)
                if ($amount -lt [decimal]0.01) { $amount = [decimal]0.01 }
                if ($amount -ge $credit.Total) {
                    $amount = [Math]::Round($credit.Total * [decimal]0.5, 2,
                        [MidpointRounding]::AwayFromZero)
                }
            }

            $method = "Cash"
            $accountId = $null
            $reference = $null
            if ((Get-RandomInt 0 100) -lt 40 -and $bankAccounts.Count -gt 0) {
                $method = "BankTransfer"
                $account = $bankAccounts[(Get-RandomInt 0 $bankAccounts.Count)]
                $accountId = $account.Id
                $paymentReference++
                $reference = "DEMO-PAY-{0:D5}" -f $paymentReference
            }

            $body = @{
                customerId = $credit.CustomerId
                amount = $amount
                method = $method
                date = ConvertTo-UtcIso $paidLocal
            }
            if ($accountId) {
                $body.receivingAccountId = $accountId
                $body.reference = $reference
            }

            $response = Invoke-Api "POST" "/api/payments" $body $owner
            if ($response.Status -ne 201 -or -not $response.Body.id) {
                Add-Failure ("Payment for a credit invoice on {0} was not saved (status {1}): {2}" -f
                    $credit.LocalDate.ToString("yyyy-MM-dd"), $response.Status,
                    (Get-ApiFailureMessage $response))
            } else {
                $script:historyPayments++
                $script:historyPaymentsTotal += $amount
            }
        }

        Write-Host ("   {0} repayments totalling {1:N2} ETB" -f
            $script:historyPayments, $script:historyPaymentsTotal) -ForegroundColor Green
    }
}

Section "History summary"
Write-Host ("   Invoices created: {0}" -f $script:historyInvoices)
Write-Host ("   Total sales:      {0:N2} ETB" -f $script:historySales)
Write-Host ("   Payments created: {0} ({1:N2} ETB)" -f
    $script:historyPayments, $script:historyPaymentsTotal)

$customerSummary = Invoke-Api "GET" "/api/customers" $null $owner
if ($customerSummary.Status -ne 200) {
    Add-Failure "Could not read customer balances ($(Get-ApiFailureMessage $customerSummary))."
} else {
    $overdueNames = New-Object System.Collections.ArrayList
    foreach ($customer in @($customerSummary.Body)) {
        $balance = [decimal]$customer.balanceOwed
        $overdue = [decimal]$customer.overdue
        if ($balance -gt 0) { $script:customersOwing++ }
        if ($overdue -gt 0) {
            $script:overdueTotal += $overdue
            [void]$overdueNames.Add(("{0} ({1:N2} ETB)" -f $customer.name, $overdue))
        }
    }

    Write-Host ("   Customers owing:  {0}" -f $script:customersOwing)
    Write-Host ("   Overdue total:    {0:N2} ETB" -f $script:overdueTotal) -ForegroundColor $(if ($script:overdueTotal -gt 0) { "Red" } else { "Gray" })
    foreach ($overdueName in $overdueNames) {
        Write-Host ("     overdue: {0}" -f $overdueName) -ForegroundColor Red
    }
}

$fromDate = $todayDate.AddDays(-29)
$fromText = $fromDate.ToString("yyyy-MM-dd")
$toText = $todayDate.ToString("yyyy-MM-dd")
$last30Ok = $true
for ($index = 0; $index -lt 30; $index++) {
    $dayText = $fromDate.AddDays($index).ToString("yyyy-MM-dd")
    $response = Invoke-Api "GET" "/api/invoices?from=$dayText&to=$dayText&limit=200" $null $owner
    if ($response.Status -ne 200) {
        Add-Failure ("Could not read invoices for {0} ({1})." -f
            $dayText, (Get-ApiFailureMessage $response))
        $last30Ok = $false
        break
    }
    foreach ($invoice in @($response.Body)) {
        if (-not $invoice.voided) {
            $script:last30Sales += [decimal]$invoice.total
        }
    }
}

$profitResponse = Invoke-Api "GET" "/api/reports/profit?from=$fromText&to=$toText&groupBy=day" $null $owner
if ($profitResponse.Status -ne 200) {
    Add-Failure "Could not read the profit report ($(Get-ApiFailureMessage $profitResponse))."
} else {
    $script:profitRevenue = [decimal]$profitResponse.Body.summary.revenue
}

Write-Host ("   Last 30 days:     {0:N2} ETB invoices | profit report revenue {1:N2} ETB" -f
    $script:last30Sales, $script:profitRevenue)
if ($last30Ok) {
    $difference = [Math]::Abs($script:last30Sales - $script:profitRevenue)
    if ($difference -gt [decimal]0.01) {
        Add-Failure ("Last-30-day invoices ({0:N2}) do not match profit revenue ({1:N2})." -f
            $script:last30Sales, $script:profitRevenue)
    } else {
        Write-Host "   Last-30-day sales match the profit report." -ForegroundColor Green
    }
}

Section "Summary"
Write-Host ("   Products created: {0}" -f $script:created)
Write-Host ("   Products skipped: {0}" -f $script:skipped)
Write-Host ("   Customers added:  {0}" -f $script:customersCreated)
Write-Host ("   Accounts added:   {0}" -f $script:accountsCreated)
Write-Host ("   Staff added:      {0}" -f $script:usersCreated)
Write-Host ("   Receipts saved:   {0} ({1} lines)" -f $script:receiptsSaved, $script:receivedLines)
Write-Host ("   Invoices added:   {0} ({1:N2} ETB)" -f $script:historyInvoices, $script:historySales)
Write-Host ("   Payments added:   {0} ({1:N2} ETB)" -f $script:historyPayments, $script:historyPaymentsTotal)
Write-Host ("   Customers owing:  {0}" -f $script:customersOwing)
Write-Host ("   Overdue total:    {0:N2} ETB" -f $script:overdueTotal)
Write-Host ("   Failures:         {0}" -f $script:failures.Count)

if ($script:failures.Count -gt 0) {
    Write-Host "Demo seed finished with failures." -ForegroundColor Red
    exit 1
}

Write-Host "Demo seed complete." -ForegroundColor Green
exit 0
