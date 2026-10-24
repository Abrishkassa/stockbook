using System.Net;
using Npgsql;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class InvoiceIdempotencyTests
{
    private readonly IntegrationFixture _fixture;

    public InvoiceIdempotencyTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Sequential_retry_returns_the_original_invoice_and_moves_stock_once()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 100);
        var customer = await TestData.CreateCustomerAsync(owner);

        var key = Guid.NewGuid().ToString();
        var body = TestData.InvoiceBody("Credit", customer.Id, item.Id, "kg", 10, 5);

        var firstResponse = await TestApi.PostAsync(owner, "/api/invoices", body, key);
        var first = await TestApi.SuccessAsync<InvoiceCreateDto>(firstResponse);

        var secondResponse = await TestApi.PostAsync(owner, "/api/invoices", body, key);
        var second = await TestApi.SuccessAsync<InvoiceCreateDto>(secondResponse);

        Assert.Equal(HttpStatusCode.Created, firstResponse.StatusCode);
        Assert.Equal(HttpStatusCode.Created, secondResponse.StatusCode);
        Assert.Equal(first.Id, second.Id);
        Assert.Equal(first.Number, second.Number);
        Assert.Equal("Owner A", first.CreatedByName);
        Assert.Equal("Owner A", second.CreatedByName);

        var movements = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "StockMovements" WHERE "InvoiceId" = @id""",
            new NpgsqlParameter("id", first.Id));
        Assert.Equal(1, movements);

        var invoices = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "Invoices" WHERE "Id" = @id""",
            new NpgsqlParameter("id", first.Id));
        Assert.Equal(1, invoices);
    }

    [Fact]
    public async Task Same_key_with_a_different_body_is_a_conflict_and_creates_nothing()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 100);
        var customer = await TestData.CreateCustomerAsync(owner);

        var key = Guid.NewGuid().ToString();
        var original = TestData.InvoiceBody("Credit", customer.Id, item.Id, "kg", 10, 5);
        await TestApi.SuccessAsync<InvoiceCreateDto>(
            await TestApi.PostAsync(owner, "/api/invoices", original, key));

        var reused = await TestApi.PostAsync(owner, "/api/invoices",
            TestData.InvoiceBody("Credit", customer.Id, item.Id, "kg", 11, 5), key);
        var error = await TestApi.ErrorAsync(reused, HttpStatusCode.Conflict);
        Assert.Equal("idempotency_conflict", error.Code);

        var list = await TestData.InvoicesAsync(owner, $"customerId={customer.Id}");
        Assert.Single(list);
    }

    [Fact]
    public async Task Concurrent_retries_with_one_key_produce_one_invoice_one_movement_set()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 100);
        var customer = await TestData.CreateCustomerAsync(owner);

        var key = Guid.NewGuid().ToString();
        var body = TestData.InvoiceBody("Credit", customer.Id, item.Id, "kg", 7, 9);

        var responses = await Task.WhenAll(
            TestApi.PostAsync(owner, "/api/invoices", body, key),
            TestApi.PostAsync(owner, "/api/invoices", body, key));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Created, r.StatusCode));
        var invoices = new List<InvoiceCreateDto>();
        foreach (var response in responses)
            invoices.Add(await TestApi.SuccessAsync<InvoiceCreateDto>(response));

        Assert.Equal(invoices[0].Id, invoices[1].Id);

        var movements = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "StockMovements" WHERE "InvoiceId" = @id""",
            new NpgsqlParameter("id", invoices[0].Id));
        Assert.Equal(1, movements);

        var stored = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "IdempotencyKeys" WHERE "Operation" = 'invoice.create' AND "Key" = @key""",
            new NpgsqlParameter("key", key));
        Assert.Equal(1, stored);
    }
}
