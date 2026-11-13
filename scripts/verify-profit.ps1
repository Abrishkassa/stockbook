#requires -Version 5.1
<#
.SYNOPSIS
  End-to-end verification of Profit Phase A against the local dev API.

.DESCRIPTION
  Run .\scripts\reset-dev.ps1 first; this script needs the dev owner on port 5199.
  It creates uniquely named product/users and checks weighted-average cost, line-cost
  snapshots, profit totals, role visibility, and all-or-nothing receipts.
  Safe to re-run: every run creates fresh rows. Exits 1 when any check fails.
  Refuses to run unless the API base is localhost.

.EXAMPLE
  .\scripts\verify-profit.ps1
#>
param(
    [string]$ApiBaseUrl = $env:API_BASE_URL,
    [int]$ApiPort = 5199,
    [double]$Tolerance = 0.01
)

$ErrorActionPreference = "Stop"
$base = if ([string]::IsNullOrWhiteSpace($ApiBaseUrl)) {
    "http://localhost:$ApiPort"
} else {
    $ApiBaseUrl.Trim().TrimEnd("/")
}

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

$runId = [Guid]::NewGuid().ToString("N").Substring(0, 8)
$ownerPassword = "Dev-Password-123!"
$userPassword = "Verify-Password-123!"
$script:passed = 0
$script:failed = 0

function Section($message) {
    Write-Host ""
    Write-Host "== $message" -ForegroundColor Cyan
}

function NumberText($value) {
    if ($null -eq $value) { return "null" }
    return ([double]$value).ToString("0.######", [Globalization.CultureInfo]::InvariantCulture)
}

function PassCheck($name, $expected, $actual) {
    $script:passed++
    Write-Host ("PASS  {0} (expected {1}, actual {2})" -f $name, $expected, $actual) `
        -ForegroundColor Green
}

function FailCheck($name, $expected, $actual) {
    $script:failed++
    Write-Host ("FAIL  {0} (expected {1}, actual {2})" -f $name, $expected, $actual) `
        -ForegroundColor Red
}

function CheckNumber($name, $expected, $actual) {
    if ($null -eq $expected -and $null -eq $actual) {
        PassCheck $name "null" "null"
    } elseif ($null -ne $expected -and $null -ne $actual -and
              [Math]::Abs([double]$expected - [double]$actual) -le $Tolerance) {
        PassCheck $name (NumberText $expected) (NumberText $actual)
    } else {
        FailCheck $name (NumberText $expected) (NumberText $actual)
    }
}

function CheckEqual($name, $expected, $actual) {
    if ("$expected" -eq "$actual") {
        PassCheck $name $expected $actual
    } else {
        FailCheck $name $expected $actual
    }
}

function CheckPresence($name, [bool]$expected, $properties, $field) {
    $actual = @($properties) -contains $field
    if ($actual -eq $expected) {
        PassCheck $name $(if ($expected) { "present" } else { "absent" }) `
            $(if ($actual) { "present" } else { "absent" })
    } else {
        FailCheck $name $(if ($expected) { "present" } else { "absent" }) `
            $(if ($actual) { "present" } else { "absent" })
    }
}

function Api {
    param(
        [string]$Method,
        [string]$Path,
        $Body,
        [string]$Token
    )

    $headers = @{}
    if ($Token) { $headers.Authorization = "Bearer $Token" }

    $request = @{
        Method = $Method
        Uri = "$base$Path"
        Headers = $headers
        UseBasicParsing = $true
        TimeoutSec = 30
    }
    if ($null -ne $Body) {
        $request.ContentType = "application/json"
        $request.Body = ($Body | ConvertTo-Json -Depth 12)
    }

    try {
        $response = Invoke-WebRequest @request
        $parsed = $null
        if ($response.Content) { $parsed = $response.Content | ConvertFrom-Json }
        return [pscustomobject]@{ Status = [int]$response.StatusCode; Body = $parsed }
    } catch {
        $status = 0
        if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
            $status = [int]$_.Exception.Response.StatusCode
        }
        $parsed = $null
        if ($_.ErrorDetails -and $_.ErrorDetails.Message) {
            try { $parsed = $_.ErrorDetails.Message | ConvertFrom-Json } catch { }
        }
        if ($null -eq $parsed -and $_.Exception.Response) {
            try {
                $stream = $_.Exception.Response.GetResponseStream()
                if ($stream) {
                    $reader = New-Object System.IO.StreamReader($stream)
                    $errorBody = $reader.ReadToEnd()
                    $reader.Dispose()
                    if ($errorBody) { $parsed = $errorBody | ConvertFrom-Json }
                }
            } catch { }
        }
        return [pscustomobject]@{ Status = $status; Body = $parsed }
    }
}

function Login($email, $pwd) {
    $response = Api "POST" "/api/auth/login" @{ email = $email; password = $pwd } $null
    if ($response.Status -ne 200 -or -not $response.Body.token) {
        throw "Login failed for $email (status $($response.Status))."
    }
    return $response.Body.token
}

function Receive($lines, $reference) {
    return Api "POST" "/api/stock/receipts" @{
        supplierName = "Verify Supplier $runId"
        documentRef = $reference
        lines = $lines
    } $owner
}

function Sell($quantity, $unitPrice) {
    return Api "POST" "/api/invoices" @{
        type = "Cash"
        lines = @(@{ itemId = $itemId; unit = "kg"; quantity = $quantity; unitPrice = $unitPrice })
    } $owner
}

Section "Health and owner login"
$health = Api "GET" "/health" $null $null
if ($health.Status -ne 200 -or $health.Body.status -ne "ok") {
    throw "The API is not healthy on $base. Run .\scripts\reset-dev.ps1 first."
}
$owner = Login "owner@dev.local" $ownerPassword
CheckEqual "Owner login" 200 (Api "GET" "/api/items" $null $owner).Status

Section "Create an isolated product (run $runId)"
$itemResponse = Api "POST" "/api/items" @{
    name = "Verify Profit $runId"
    sku = "VERIFY-$runId"
    baseUnit = "kg"
    reorderLevel = 0
    conversions = @(@{ unitName = "bag"; factorToBase = 50 })
} $owner
CheckEqual "Product created" 201 $itemResponse.Status
if ($itemResponse.Status -ne 201) { throw "Cannot continue without a product." }
$itemId = $itemResponse.Body.id

Section "Weighted-average receipts"
$receipt1 = Receive @(@{ itemId = $itemId; quantity = 100; unit = "kg"; unitCost = 10 }) "V-$runId-1"
CheckEqual "Receipt 100 kg @ 10 created" 201 $receipt1.Status
CheckNumber "Average after 100 kg @ 10" 10 (Api "GET" "/api/items/$itemId" $null $owner).Body.averageCostPerBase

$receipt2 = Receive @(@{ itemId = $itemId; quantity = 50; unit = "kg"; unitCost = 16 }) "V-$runId-2"
CheckEqual "Receipt 50 kg @ 16 created" 201 $receipt2.Status
CheckNumber "Average after 100 @ 10 + 50 @ 16" 12 (Api "GET" "/api/items/$itemId" $null $owner).Body.averageCostPerBase

$receipt3 = Receive @(@{ itemId = $itemId; quantity = 2; unit = "bag"; unitCost = 650 }) "V-$runId-3"
CheckEqual "Receipt 2 bags @ 650 created" 201 $receipt3.Status
CheckNumber "2 bags @ 650 stored per kg" 13 @($receipt3.Body.lines)[0].unitCostPerBase
CheckNumber "Average after 2 bags @ 650" 12.40 (Api "GET" "/api/items/$itemId" $null $owner).Body.averageCostPerBase

Section "Sales and snapshots"
$sale1 = Sell 40 20
CheckEqual "Sale 40 kg @ 20 created" 201 $sale1.Status
$today = (Api "GET" "/api/reports/daily-summary" $null $owner).Body.date
CheckEqual "Addis report date available" $true (-not [string]::IsNullOrWhiteSpace($today))

$profit1 = (Api "GET" "/api/reports/profit?from=$today&to=$today&groupBy=day&itemIds=$itemId" $null $owner).Body
CheckNumber "Line cost of 40 kg sale" 496.00 $profit1.summary.costOfGoods

$receipt4 = Receive @(@{ itemId = $itemId; quantity = 100; unit = "kg"; unitCost = 20 }) "V-$runId-4"
CheckEqual "Receipt 100 kg @ 20 created" 201 $receipt4.Status
CheckNumber "Average after 100 kg @ 20" 14.851613 (Api "GET" "/api/items/$itemId" $null $owner).Body.averageCostPerBase

$sale2 = Sell 10 20
CheckEqual "Sale 10 kg @ 20 created" 201 $sale2.Status
$profit2 = (Api "GET" "/api/reports/profit?from=$today&to=$today&groupBy=day&itemIds=$itemId" $null $owner).Body
CheckNumber "Line cost of 10 kg sale" 148.52 ([double]$profit2.summary.costOfGoods - [double]$profit1.summary.costOfGoods)

Section "Profit report before void"
CheckNumber "Revenue" 1000.00 $profit2.summary.revenue
CheckNumber "Cost of goods" 644.52 $profit2.summary.costOfGoods
CheckNumber "Gross profit" 355.48 $profit2.summary.grossProfit
CheckNumber "Margin %" 35.55 ([double]$profit2.summary.marginPercent * 100)
CheckNumber "Cost coverage %" 100 ([double]$profit2.summary.costCoveragePercent * 100)

Section "Void the first sale"
$void = Api "POST" "/api/invoices/$($sale1.Body.id)/void" @{ reason = "verify-profit script" } $owner
CheckEqual "First sale voided" 200 $void.Status
$profit3 = (Api "GET" "/api/reports/profit?from=$today&to=$today&groupBy=day&itemIds=$itemId" $null $owner).Body
CheckNumber "Voided revenue" 800.00 $profit3.summary.voidedRevenue
CheckNumber "Voided cost" 496.00 $profit3.summary.voidedCost
CheckNumber "Net gross profit" 51.48 $profit3.summary.netGrossProfit
CheckNumber "First sale snapshot unchanged (cost of goods)" 644.52 $profit3.summary.costOfGoods

Section "Role boundaries"
$warehouseEmail = "warehouse-$runId@verify.local"
$salesEmail = "sales-$runId@verify.local"
$warehouseUser = Api "POST" "/api/users" @{
    email = $warehouseEmail; displayName = "Verify Warehouse $runId"
    password = $userPassword; role = "Warehouse"
} $owner
$salesUser = Api "POST" "/api/users" @{
    email = $salesEmail; displayName = "Verify Sales $runId"
    password = $userPassword; role = "Sales"
} $owner
CheckEqual "Warehouse user created" 201 $warehouseUser.Status
CheckEqual "Sales user created" 201 $salesUser.Status
$warehouse = Login $warehouseEmail $userPassword
$sales = Login $salesEmail $userPassword

$warehouseReceipt = Api "POST" "/api/stock/receipts" @{
    lines = @(@{ itemId = $itemId; quantity = 1; unit = "kg"; unitCost = 5 })
} $warehouse
CheckEqual "Warehouse sending unitCost is 403" 403 $warehouseReceipt.Status

$priceWrite = Api "PUT" "/api/prices/$itemId" @{
    prices = @(@{ unitName = "bag"; price = 1000 })
} $owner
CheckEqual "Owner writes the price list" 200 $priceWrite.Status

$salesItem = @((Api "GET" "/api/items" $null $sales).Body) | Where-Object { $_.id -eq $itemId }
if (-not $salesItem) { throw "Sales cannot see the verify product." }
$salesProps = @($salesItem.PSObject.Properties.Name)
CheckPresence "Sales sees prices" $true $salesProps "prices"
CheckNumber "Sales sees the bag price" 1000 @($salesItem.prices)[0].price
CheckPresence "Sales does not see averageCostPerBase" $false $salesProps "averageCostPerBase"
CheckPresence "Sales does not see lastCostPerBase" $false $salesProps "lastCostPerBase"
CheckPresence "Sales does not see stockValue" $false $salesProps "stockValue"

$warehouseItem = @((Api "GET" "/api/items" $null $warehouse).Body) | Where-Object { $_.id -eq $itemId }
if (-not $warehouseItem) { throw "Warehouse cannot see the verify product." }
$warehouseProps = @($warehouseItem.PSObject.Properties.Name)
CheckPresence "Warehouse does not see prices" $false $warehouseProps "prices"
CheckPresence "Warehouse does not see averageCostPerBase" $false $warehouseProps "averageCostPerBase"
CheckPresence "Warehouse does not see lastCostPerBase" $false $warehouseProps "lastCostPerBase"
CheckPresence "Warehouse does not see stockValue" $false $warehouseProps "stockValue"

Section "All-or-nothing receipt"
$before = (Api "GET" "/api/items/$itemId" $null $owner).Body
$invalidReceipt = Api "POST" "/api/stock/receipts" @{
    documentRef = "V-$runId-INVALID"
    lines = @(
        @{ itemId = $itemId; quantity = 5; unit = "kg"; unitCost = 9 },
        @{ itemId = [string][Guid]::NewGuid(); quantity = 1; unit = "kg"; unitCost = 9 }
    )
} $owner
CheckEqual "Receipt with one invalid line is rejected" 400 $invalidReceipt.Status
CheckEqual "Rejection names the problem" "item_not_found" $invalidReceipt.Body.code
$after = (Api "GET" "/api/items/$itemId" $null $owner).Body
CheckNumber "Invalid receipt saved no stock" $before.balance $after.balance
CheckNumber "Invalid receipt left the average unchanged" $before.averageCostPerBase $after.averageCostPerBase

Section "Result"
Write-Host ("{0} passed, {1} failed" -f $script:passed, $script:failed) `
    -ForegroundColor $(if ($script:failed -eq 0) { "Green" } else { "Red" })
if ($script:failed -gt 0) { exit 1 }
exit 0
