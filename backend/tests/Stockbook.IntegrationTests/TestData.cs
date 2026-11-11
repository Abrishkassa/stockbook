using System.Net;
using System.Text.Json;
using Stockbook.Application.Reports;
using Xunit;

namespace Stockbook.IntegrationTests;

public static class TestData
{
    public static DateOnly Today => BusinessTime.Today(DateTime.UtcNow);

    /// <summary>A UTC instant safely inside the Addis business day for <paramref name="date"/>.</summary>
    public static DateTime MiddayUtc(DateOnly date) =>
        BusinessTime.DayRangeUtc(date).StartUtc.AddHours(12);

    public static async Task<ItemDto> CreateItemAsync(
        HttpClient client,
        string? name = null,
        string baseUnit = "kg",
        decimal reorderLevel = 0,
        params (string Unit, decimal Factor)[] sellingUnits)
    {
        var body = new
        {
            name = name ?? $"Item {Guid.NewGuid():N}",
            sku = $"SKU-{Guid.NewGuid():N}",
            baseUnit,
            reorderLevel,
            conversions = sellingUnits
                .Select(u => new { unitName = u.Unit, factorToBase = u.Factor })
                .ToArray()
        };

        var response = await TestApi.PostAsync(client, "/api/items", body);
        return await TestApi.SuccessAsync<ItemDto>(response);
    }

    public static async Task ReceiveStockAsync(
        HttpClient client,
        Guid itemId,
        decimal quantity,
        string unit = "kg",
        string? note = null,
        string? supplierName = null,
        string? documentRef = null,
        decimal? unitCost = null)
    {
        var response = await TestApi.PostAsync(client, "/api/stock/receive",
            new { itemId, quantity, unit, note, supplierName, documentRef, unitCost });
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    public static async Task<ReceiptResponseDto> CreateReceiptAsync(
        HttpClient client, object body, string? idempotencyKey = null)
    {
        var response = await TestApi.PostAsync(
            client, "/api/stock/receipts", body, idempotencyKey);
        return await TestApi.SuccessAsync<ReceiptResponseDto>(response);
    }

    public static async Task<PendingCostDto[]> PendingCostsAsync(
        HttpClient client, int? limit = null)
    {
        var suffix = limit is null ? "" : $"?limit={limit}";
        return await TestApi.SuccessAsync<PendingCostDto[]>(
            await TestApi.GetAsync(client, "/api/stock/pending-costs" + suffix));
    }

    public static async Task<MovementCostResponseDto> SetMovementCostAsync(
        HttpClient client, Guid movementId, decimal unitCost, string unit = "kg")
    {
        var response = await TestApi.PatchAsync(
            client, $"/api/stock/movements/{movementId}/cost",
            new { unitCost, unit });
        return await TestApi.SuccessAsync<MovementCostResponseDto>(response);
    }

    public static async Task<PriceItemDto[]> PricesAsync(HttpClient client) =>
        await TestApi.SuccessAsync<PriceItemDto[]>(
            await TestApi.GetAsync(client, "/api/prices"));

    public static async Task<PriceSetResponseDto> SetPricesAsync(
        HttpClient client, Guid itemId, object body)
    {
        var response = await TestApi.PutAsync(client, $"/api/prices/{itemId}", body);
        return await TestApi.SuccessAsync<PriceSetResponseDto>(response);
    }

    public static async Task<BulkPriceResponseDto> BulkPricesAsync(
        HttpClient client, object body) =>
        await TestApi.SuccessAsync<BulkPriceResponseDto>(
            await TestApi.PostAsync(client, "/api/prices/bulk", body));

    public static async Task<Stockbook.Application.Reports.ProfitReport> ProfitAsync(
        HttpClient client,
        DateOnly from,
        DateOnly to,
        string groupBy = "day",
        IEnumerable<Guid>? itemIds = null)
    {
        var url = $"/api/reports/profit?from={from:yyyy-MM-dd}" +
                  $"&to={to:yyyy-MM-dd}&groupBy={groupBy}";
        if (itemIds is not null)
            url += "&itemIds=" + string.Join(',', itemIds);

        return await TestApi.SuccessAsync<Stockbook.Application.Reports.ProfitReport>(
            await TestApi.GetAsync(client, url));
    }

    public static async Task<ReceivingAccountDto> CreateAccountAsync(
        HttpClient client,
        string? name = null,
        string accountNumber = "1000123456",
        string? holderName = "Stockbook Test",
        string type = "Bank")
    {
        var response = await TestApi.PostAsync(client, "/api/accounts", new
        {
            name = name ?? $"Account {Guid.NewGuid():N}",
            accountNumber,
            holderName,
            type
        });
        return await TestApi.SuccessAsync<ReceivingAccountDto>(response);
    }

    public static async Task<ReceivingAccountDto[]> AccountsAsync(HttpClient client) =>
        await TestApi.SuccessAsync<ReceivingAccountDto[]>(
            await TestApi.GetAsync(client, "/api/accounts"));

    public static async Task AdjustStockAsync(
        HttpClient client, Guid itemId, decimal quantity, string unit, string reason)
    {
        var response = await TestApi.PostAsync(client, "/api/stock/adjust",
            new { itemId, quantity, unit, reason });
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    public static async Task<CustomerBasicDto> CreateCustomerAsync(
        HttpClient client,
        string? name = null,
        string? phone = "0911000000",
        decimal? creditLimit = null)
    {
        var response = await TestApi.PostAsync(client, "/api/customers",
            new { name = name ?? $"Customer {Guid.NewGuid():N}", phone, creditLimit });
        return await TestApi.SuccessAsync<CustomerBasicDto>(response);
    }

    public static object InvoiceBody(
        string type,
        Guid? customerId,
        Guid itemId,
        string unit,
        decimal quantity,
        decimal unitPrice,
        DateTime? issuedAt = null,
        string? paymentMethod = null,
        Guid? receivingAccountId = null,
        string? paymentReference = null) => new
    {
        type,
        customerId,
        issuedAt,
        paymentMethod,
        receivingAccountId,
        paymentReference,
        lines = new[]
        {
            new { itemId, unit, quantity, unitPrice }
        }
    };

    public static async Task<InvoiceCreateDto> CreateInvoiceAsync(
        HttpClient client,
        string type,
        Guid? customerId,
        Guid itemId,
        string unit,
        decimal quantity,
        decimal unitPrice,
        DateTime? issuedAt = null,
        string? idempotencyKey = null,
        string? paymentMethod = null,
        Guid? receivingAccountId = null,
        string? paymentReference = null)
    {
        var response = await TestApi.PostAsync(
            client,
            "/api/invoices",
            InvoiceBody(
                type, customerId, itemId, unit, quantity, unitPrice, issuedAt,
                paymentMethod, receivingAccountId, paymentReference),
            idempotencyKey);

        return await TestApi.SuccessAsync<InvoiceCreateDto>(response);
    }

    public static async Task<PaymentDto> CreatePaymentAsync(
        HttpClient client,
        Guid customerId,
        decimal amount,
        string method = "Cash",
        DateTime? date = null,
        string? reference = null,
        string? idempotencyKey = null,
        Guid? receivingAccountId = null)
    {
        var response = await TestApi.PostAsync(
            client,
            "/api/payments",
            new { customerId, amount, method, date, reference, receivingAccountId },
            idempotencyKey);

        return await TestApi.SuccessAsync<PaymentDto>(response);
    }

    public static async Task<CustomerDetailDto> CustomerDetailAsync(
        HttpClient client, Guid customerId) =>
        await TestApi.SuccessAsync<CustomerDetailDto>(
            await TestApi.GetAsync(client, $"/api/customers/{customerId}"));

    public static async Task<CollectionCurrentDto> CurrentCollectionAsync(HttpClient client) =>
        await TestApi.SuccessAsync<CollectionCurrentDto>(
            await TestApi.GetAsync(client, "/api/collections/current"));

    public static async Task<CollectionSubmissionDto> SubmitCollectionAsync(
        HttpClient client,
        decimal declaredCash,
        string? note = null,
        string? idempotencyKey = null)
    {
        var response = await TestApi.PostAsync(
            client, "/api/collections/submit",
            new { declaredCash, note }, idempotencyKey);
        return await TestApi.SuccessAsync<CollectionSubmissionDto>(response);
    }

    public static async Task<CollectionSubmissionDto[]> CollectionsAsync(
        HttpClient client, string query = "")
    {
        var suffix = string.IsNullOrEmpty(query) ? "" : "?" + query;
        return await TestApi.SuccessAsync<CollectionSubmissionDto[]>(
            await TestApi.GetAsync(client, "/api/collections" + suffix));
    }

    public static async Task<StockMovementsDto> StockMovementsAsync(
        HttpClient client, string query = "")
    {
        var suffix = string.IsNullOrEmpty(query) ? "" : "?" + query;
        return await TestApi.SuccessAsync<StockMovementsDto>(
            await TestApi.GetAsync(client, "/api/stock/movements" + suffix));
    }

    public static async Task<BinCardEntryDto[]> BinCardAsync(HttpClient client, Guid itemId) =>
        await TestApi.SuccessAsync<BinCardEntryDto[]>(
            await TestApi.GetAsync(client, $"/api/stock/bincard/{itemId}"));

    public static async Task<CustomerDto[]> CustomersAsync(HttpClient client) =>
        await TestApi.SuccessAsync<CustomerDto[]>(
            await TestApi.GetAsync(client, "/api/customers"));

    public static async Task<CustomerDto> CustomerAsync(HttpClient client, Guid customerId)
    {
        var all = await CustomersAsync(client);
        return Assert.Single(all, c => c.Id == customerId);
    }

    public static async Task<LedgerDto> LedgerAsync(HttpClient client, Guid customerId) =>
        await TestApi.SuccessAsync<LedgerDto>(
            await TestApi.GetAsync(client, $"/api/customers/{customerId}/ledger"));

    public static async Task<ItemDto> ItemAsync(HttpClient client, Guid itemId) =>
        await TestApi.SuccessAsync<ItemDto>(
            await TestApi.GetAsync(client, $"/api/items/{itemId}"));

    public static async Task<ReportDto> ReportAsync(HttpClient client, DateOnly? date = null) =>
        await TestApi.SuccessAsync<ReportDto>(
            await TestApi.GetAsync(
                client,
                "/api/reports/daily-summary" + (date is null ? "" : $"?date={date:yyyy-MM-dd}")));

    public static async Task<InvoiceListDto[]> InvoicesAsync(
        HttpClient client, string query = "")
    {
        var suffix = string.IsNullOrEmpty(query) ? "" : "?" + query;
        return await TestApi.SuccessAsync<InvoiceListDto[]>(
            await TestApi.GetAsync(client, "/api/invoices" + suffix));
    }

    public static async Task<InvoiceDetailDto> InvoiceAsync(HttpClient client, Guid invoiceId) =>
        await TestApi.SuccessAsync<InvoiceDetailDto>(
            await TestApi.GetAsync(client, $"/api/invoices/{invoiceId}"));

    public static async Task<PaymentDto> PaymentAsync(HttpClient client, Guid paymentId) =>
        await TestApi.SuccessAsync<PaymentDto>(
            await TestApi.GetAsync(client, $"/api/payments/{paymentId}"));

    public static async Task<LastPriceDto[]> LastPricesAsync(
        HttpClient client, Guid? customerId = null) =>
        await TestApi.SuccessAsync<LastPriceDto[]>(
            await TestApi.GetAsync(
                client,
                "/api/items/last-prices" +
                (customerId is null ? "" : $"?customerId={customerId}")));

    public static async Task<PaymentListDto[]> PaymentsAsync(
        HttpClient client, string query = "")
    {
        var suffix = string.IsNullOrEmpty(query) ? "" : "?" + query;
        return await TestApi.SuccessAsync<PaymentListDto[]>(
            await TestApi.GetAsync(client, "/api/payments" + suffix));
    }

    public static async Task<CreatedUser> CreateUserAsync(
        HttpClient ownerClient,
        string role,
        string? displayName = null,
        string? password = null)
    {
        var email = $"user-{Guid.NewGuid():N}@test.local";
        var chosenPassword = password ?? IntegrationFixture.Password;

        var response = await TestApi.PostAsync(ownerClient, "/api/users", new
        {
            email,
            displayName = displayName ?? $"Test {role}",
            password = chosenPassword,
            role
        });

        return new CreatedUser(
            await TestApi.SuccessAsync<UserDto>(response), email, chosenPassword);
    }
}

public record CreatedUser(UserDto User, string Email, string Password);
