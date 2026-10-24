using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class InvoiceListTests
{
    private readonly IntegrationFixture _fixture;

    public InvoiceListTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task List_filters_by_customer_and_business_day_newest_first_with_a_limit()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 100);
        var customer = await TestData.CreateCustomerAsync(owner);

        var olderDate = TestData.Today.AddDays(-5);
        var newerDate = TestData.Today.AddDays(-2);
        var older = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 1, 10,
            TestData.MiddayUtc(olderDate));
        var newer = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 1, 20,
            TestData.MiddayUtc(newerDate));

        var all = await TestData.InvoicesAsync(owner, $"customerId={customer.Id}");
        Assert.Equal(2, all.Length);
        Assert.Equal(newer.Id, all[0].Id);
        Assert.Equal(older.Id, all[1].Id);
        Assert.Equal(customer.Name, all[0].CustomerName);
        Assert.False(all[0].Voided);
        Assert.Equal("Credit", all[0].Type);
        Assert.Equal(20, all[0].Total);
        Assert.Equal("Owner A", all[0].CreatedByName);

        var ranged = await TestData.InvoicesAsync(
            owner,
            $"customerId={customer.Id}&from={olderDate:yyyy-MM-dd}&to={olderDate:yyyy-MM-dd}");
        Assert.Equal(older.Id, Assert.Single(ranged).Id);

        var limited = await TestData.InvoicesAsync(owner, $"customerId={customer.Id}&limit=1");
        Assert.Equal(newer.Id, Assert.Single(limited).Id);

        var reversed = await TestApi.GetAsync(owner,
            $"/api/invoices?customerId={customer.Id}&from={newerDate:yyyy-MM-dd}&to={olderDate:yyyy-MM-dd}");
        var reversedError = await TestApi.ErrorAsync(reversed, HttpStatusCode.BadRequest);
        Assert.Equal("validation_error", reversedError.Code);
        Assert.Equal("from", reversedError.Field);

        var zeroLimit = await TestApi.GetAsync(owner, "/api/invoices?limit=0");
        var limitError = await TestApi.ErrorAsync(zeroLimit, HttpStatusCode.BadRequest);
        Assert.Equal("limit", limitError.Field);
    }
}
