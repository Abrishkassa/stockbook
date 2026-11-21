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
       6% higher than the first delivery.

  The demo keeps three deliberate warnings:
    CEM-01 at 60% of its reorder level (Low)
    STL-10 at 70% of its reorder level (Low)
    DOR-04 with no stock at all (Out)

  Safe to re-run: existing product codes are skipped, and a product that already has a
  movement for a DEMO-OPEN reference is not received again. Refuses to run unless the
  API base is localhost. Exits 1 when any product or receipt fails.

.EXAMPLE
  .\scripts\seed-demo.ps1

.EXAMPLE
  .\scripts\seed-demo.ps1 -ApiBaseUrl http://127.0.0.1:5199
#>
param(
    [string]$ApiBaseUrl = $env:API_BASE_URL,
    [int]$ApiPort = 5199,
    [string]$CsvPath = ""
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
$openRef = "DEMO-OPEN-1"
$restockRef = "DEMO-OPEN-2"
$openSupplier = "Demo opening stock"
$restockSupplier = "Demo restock"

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

    foreach ($expected in $expectedWarnings) {
        $item = $finalItemsByCode[$expected.Code]
        if (-not $item) {
            Add-Failure "Demo warning check: product $($expected.Code) is missing."
            continue
        }

        $balance = [double]$item.balance
        $balanceMatches = [Math]::Abs($balance - [double]$expected.Balance) -le 0.0005
        $isLow = [bool]$item.isLow
        if (-not $balanceMatches -or -not $isLow) {
            Add-Failure ("Demo warning check: {0} expected {1} / Low, found balance {2} / isLow {3}." -f
                $expected.Code, $expected.Balance, $balance, $isLow)
        } else {
            Write-Host ("   {0}: balance {1}, {2}" -f
                $expected.Code, $balance, $expected.Kind) -ForegroundColor $(if ($expected.Kind -eq "Out") { "Yellow" } else { "DarkYellow" })
        }
    }
}

Section "Summary"
Write-Host ("   Products created: {0}" -f $script:created)
Write-Host ("   Products skipped: {0}" -f $script:skipped)
Write-Host ("   Receipts saved:   {0} ({1} lines)" -f $script:receiptsSaved, $script:receivedLines)
Write-Host ("   Failures:         {0}" -f $script:failures.Count)

if ($script:failures.Count -gt 0) {
    Write-Host "Demo seed finished with failures." -ForegroundColor Red
    exit 1
}

Write-Host "Demo seed complete." -ForegroundColor Green
exit 0
