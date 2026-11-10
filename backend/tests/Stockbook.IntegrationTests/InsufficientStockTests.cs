using System.Net;
using Npgsql;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class InsufficientStockTests
{
    private readonly IntegrationFixture _fixture;

    public InsufficientStockTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Selling_exactly_the_available_quantity_succeeds()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 10);
        var customer = await TestData.CreateCustomerAsync(owner);

        var created = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 10, 50);

        Assert.Equal(500, created.Total);
        Assert.Equal(0, (await TestData.ItemAsync(owner, item.Id)).Balance);
        Assert.Single(await TestData.InvoicesAsync(owner, $"customerId={customer.Id}"));
    }

    [Fact]
    public async Task Selling_one_more_is_rejected_and_saves_nothing_or_a_number()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 5);
        var customer = await TestData.CreateCustomerAsync(owner);

        var invoiceCountBefore = await InvoiceCountAsync();
        var movementCountBefore = await MovementCountAsync(item.Id);
        var sequenceBefore = await LastInvoiceNumberAsync();

        var response = await TestApi.PostAsync(owner, "/api/invoices",
            TestData.InvoiceBody("Credit", customer.Id, item.Id, "kg", 6, 50));
        var error = await TestApi.ErrorAsync(response, HttpStatusCode.Conflict);

        Assert.Equal("insufficient_stock", error.Code);
        var detail = Assert.Single(error.Details!);
        Assert.Equal(item.Id, detail.ItemId);
        Assert.Equal(item.Name, detail.Name);
        Assert.Equal(6, detail.Requested);
        Assert.Equal(5, detail.Available);
        Assert.Equal("kg", detail.BaseUnit);

        Assert.Equal(invoiceCountBefore, await InvoiceCountAsync());
        Assert.Equal(movementCountBefore, await MovementCountAsync(item.Id));
        Assert.Equal(sequenceBefore, await LastInvoiceNumberAsync());
        Assert.Equal(5, (await TestData.ItemAsync(owner, item.Id)).Balance);
    }

    [Fact]
    public async Task Same_product_on_two_lines_is_summed()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 10);
        var customer = await TestData.CreateCustomerAsync(owner);

        var response = await TestApi.PostAsync(owner, "/api/invoices", new
        {
            type = "Credit",
            customerId = customer.Id,
            lines = new[]
            {
                new { itemId = item.Id, unit = "kg", quantity = 6m, unitPrice = 50m },
                new { itemId = item.Id, unit = "kg", quantity = 5m, unitPrice = 50m }
            }
        });

        var error = await TestApi.ErrorAsync(response, HttpStatusCode.Conflict);
        Assert.Equal("insufficient_stock", error.Code);
        var detail = Assert.Single(error.Details!);
        Assert.Equal(11, detail.Requested);
        Assert.Equal(10, detail.Available);
        Assert.Empty(await TestData.InvoicesAsync(owner, $"customerId={customer.Id}"));
        Assert.Equal(10, (await TestData.ItemAsync(owner, item.Id)).Balance);
    }

    [Fact]
    public async Task Negative_adjustment_beyond_the_balance_is_rejected()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 10);

        var response = await TestApi.PostAsync(owner, "/api/stock/adjust", new
        {
            itemId = item.Id,
            quantity = -11m,
            unit = "kg",
            reason = "damaged"
        });

        var error = await TestApi.ErrorAsync(response, HttpStatusCode.Conflict);
        Assert.Equal("insufficient_stock", error.Code);
        var detail = Assert.Single(error.Details!);
        Assert.Equal(11, detail.Requested);
        Assert.Equal(10, detail.Available);
        Assert.Equal("kg", detail.BaseUnit);
        Assert.Equal(10, (await TestData.ItemAsync(owner, item.Id)).Balance);
        Assert.Equal(1, await MovementCountAsync(item.Id));

        // Removing exactly the remaining stock is allowed.
        await TestData.AdjustStockAsync(owner, item.Id, -10, "kg", "stock count");
        Assert.Equal(0, (await TestData.ItemAsync(owner, item.Id)).Balance);
    }

    [Fact]
    public async Task A_rejected_invoice_does_not_consume_its_idempotency_key()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 5);
        var customer = await TestData.CreateCustomerAsync(owner);

        var key = Guid.NewGuid().ToString();
        var body = TestData.InvoiceBody("Credit", customer.Id, item.Id, "kg", 6, 50);

        var rejected = await TestApi.PostAsync(owner, "/api/invoices", body, key);
        await TestApi.ErrorAsync(rejected, HttpStatusCode.Conflict);
        Assert.Equal(0, await IdempotencyKeyCountAsync(key));

        await TestData.ReceiveStockAsync(owner, item.Id, 1);
        var retried = await TestApi.PostAsync(owner, "/api/invoices", body, key);
        Assert.Equal(HttpStatusCode.Created, retried.StatusCode);
        await TestApi.SuccessAsync<InvoiceCreateDto>(retried);

        Assert.Equal(1, await IdempotencyKeyCountAsync(key));
        Assert.Equal(0, (await TestData.ItemAsync(owner, item.Id)).Balance);
        Assert.Single(await TestData.InvoicesAsync(owner, $"customerId={customer.Id}"));
    }

    [Fact]
    public async Task Two_simultaneous_sales_of_the_last_units_let_exactly_one_succeed()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 5);
        var customer = await TestData.CreateCustomerAsync(owner);
        var body = TestData.InvoiceBody("Credit", customer.Id, item.Id, "kg", 5, 50);

        var responses = await Task.WhenAll(
            TestApi.PostAsync(owner, "/api/invoices", body),
            TestApi.PostAsync(owner, "/api/invoices", body));

        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Created);
        var loser = Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
        var error = await TestApi.ErrorAsync(loser, HttpStatusCode.Conflict);
        Assert.Equal("insufficient_stock", error.Code);

        Assert.Equal(0, (await TestData.ItemAsync(owner, item.Id)).Balance);
        Assert.Single(await TestData.InvoicesAsync(owner, $"customerId={customer.Id}"));

        var card = await TestData.BinCardAsync(owner, item.Id);
        Assert.All(card, entry => Assert.True(entry.RunningBalance >= 0));
    }

    [Fact]
    public async Task Unit_conversion_from_bags_to_kg_is_respected()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));
        await TestData.ReceiveStockAsync(owner, item.Id, 100, "kg");
        var customer = await TestData.CreateCustomerAsync(owner);

        var response = await TestApi.PostAsync(owner, "/api/invoices",
            TestData.InvoiceBody("Credit", customer.Id, item.Id, "bag", 2.5m, 500));
        var error = await TestApi.ErrorAsync(response, HttpStatusCode.Conflict);
        var detail = Assert.Single(error.Details!);
        Assert.Equal(125, detail.Requested);
        Assert.Equal(100, detail.Available);
        Assert.Equal("kg", detail.BaseUnit);
        Assert.Equal(100, (await TestData.ItemAsync(owner, item.Id)).Balance);

        var created = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "bag", 2, 500);
        Assert.Equal(1000, created.Total);
        Assert.Equal(0, (await TestData.ItemAsync(owner, item.Id)).Balance);
    }

    [Fact]
    public async Task Another_tenants_stock_cannot_be_sold()
    {
        using var ownerA = await _fixture.ClientForAsync("owner@test.local");
        using var ownerB = await _fixture.ClientForAsync("owner-b@test.local");
        var itemA = await TestData.CreateItemAsync(ownerA, baseUnit: "kg");
        await TestData.ReceiveStockAsync(ownerA, itemA.Id, 10);
        var customerB = await TestData.CreateCustomerAsync(ownerB);

        var response = await TestApi.PostAsync(ownerB, "/api/invoices",
            TestData.InvoiceBody("Credit", customerB.Id, itemA.Id, "kg", 1, 50));
        var error = await TestApi.ErrorAsync(response, HttpStatusCode.BadRequest);
        Assert.Equal("item_not_found", error.Code);

        Assert.Equal(10, (await TestData.ItemAsync(ownerA, itemA.Id)).Balance);
        Assert.Empty(await TestData.InvoicesAsync(ownerB, $"customerId={customerB.Id}"));
    }

    private async Task<long> InvoiceCountAsync() =>
        await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "Invoices" WHERE "BusinessId" = @business""",
            new NpgsqlParameter("business", _fixture.BusinessA));

    private async Task<long> MovementCountAsync(Guid itemId) =>
        await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "StockMovements" WHERE "ItemId" = @item""",
            new NpgsqlParameter("item", itemId));

    private async Task<long> LastInvoiceNumberAsync() =>
        await _fixture.ScalarAsync<long>(
            """
            SELECT COALESCE(MAX("LastNumber"), 0)::bigint
            FROM "InvoiceSequences" WHERE "BusinessId" = @business
            """,
            new NpgsqlParameter("business", _fixture.BusinessA));

    private async Task<long> IdempotencyKeyCountAsync(string key) =>
        await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "IdempotencyKeys" WHERE "Key" = @key""",
            new NpgsqlParameter("key", key));
}
