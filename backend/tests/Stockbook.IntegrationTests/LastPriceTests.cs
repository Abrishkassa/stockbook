using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class LastPriceTests
{
    private readonly IntegrationFixture _fixture;

    public LastPriceTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Last_price_prefers_the_customer_then_falls_back_and_ignores_voids()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");

        var cement = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));
        var sand = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));
        await TestData.ReceiveStockAsync(owner, cement.Id, 10, "bag");
        await TestData.ReceiveStockAsync(owner, sand.Id, 10, "bag");

        var firstCustomer = await TestData.CreateCustomerAsync(owner);
        var secondCustomer = await TestData.CreateCustomerAsync(owner);

        await TestData.CreateInvoiceAsync(
            owner, "Credit", firstCustomer.Id, cement.Id, "bag", 1, 600,
            TestData.MiddayUtc(TestData.Today.AddDays(-5)));
        await TestData.CreateInvoiceAsync(
            owner, "Credit", secondCustomer.Id, sand.Id, "bag", 1, 450,
            TestData.MiddayUtc(TestData.Today.AddDays(-4)));
        await TestData.CreateInvoiceAsync(
            owner, "Credit", secondCustomer.Id, cement.Id, "bag", 1, 750,
            TestData.MiddayUtc(TestData.Today.AddDays(-3)));
        await TestData.CreateInvoiceAsync(
            owner, "Credit", firstCustomer.Id, cement.Id, "bag", 1, 700,
            TestData.MiddayUtc(TestData.Today.AddDays(-2)));

        // The newest cement line belongs to the other customer, but it was voided.
        var voided = await TestData.CreateInvoiceAsync(
            owner, "Credit", secondCustomer.Id, cement.Id, "bag", 1, 900,
            TestData.MiddayUtc(TestData.Today.AddDays(-1)));
        var voidResponse = await TestApi.PostAsync(
            owner, $"/api/invoices/{voided.Id}/void", new { reason = "Price was keyed twice" });
        Assert.Equal(HttpStatusCode.OK, voidResponse.StatusCode);

        var forFirst = await TestData.LastPricesAsync(sales, firstCustomer.Id);
        var firstCement = Assert.Single(forFirst, price => price.ItemId == cement.Id);
        Assert.Equal("bag", firstCement.UnitName);
        Assert.Equal(700, firstCement.UnitPrice);
        Assert.Equal(firstCustomer.Id, firstCement.CustomerId);
        Assert.True(firstCement.ForCustomer);
        Assert.Equal(TestData.MiddayUtc(TestData.Today.AddDays(-2)), firstCement.IssuedAt);

        var firstSand = Assert.Single(forFirst, price => price.ItemId == sand.Id);
        Assert.Equal(450, firstSand.UnitPrice);
        Assert.Equal(secondCustomer.Id, firstSand.CustomerId);
        Assert.False(firstSand.ForCustomer);

        var forSecond = await TestData.LastPricesAsync(sales, secondCustomer.Id);
        var secondCement = Assert.Single(forSecond, price => price.ItemId == cement.Id);
        Assert.Equal(750, secondCement.UnitPrice);
        Assert.True(secondCement.ForCustomer);

        var anyone = await TestData.LastPricesAsync(sales);
        Assert.Equal(700, Assert.Single(anyone, price => price.ItemId == cement.Id).UnitPrice);
        Assert.Equal(450, Assert.Single(anyone, price => price.ItemId == sand.Id).UnitPrice);
    }

    [Fact]
    public async Task Last_price_is_limited_to_owner_and_sales_and_hides_foreign_customers()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");
        using var ownerB = await _fixture.ClientForAsync("owner-b@test.local");

        var item = await TestData.CreateItemAsync(owner, baseUnit: "pcs");
        await TestData.ReceiveStockAsync(owner, item.Id, 1, "pcs");
        var customer = await TestData.CreateCustomerAsync(owner);
        await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "pcs", 1, 25);
        var foreignCustomer = await TestData.CreateCustomerAsync(ownerB);

        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.GetAsync(sales, "/api/items/last-prices")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.GetAsync(warehouse, "/api/items/last-prices")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.GetAsync(accountant, "/api/items/last-prices")).StatusCode);

        var foreign = await TestApi.GetAsync(
            owner, $"/api/items/last-prices?customerId={foreignCustomer.Id}");
        var foreignError = await TestApi.ErrorAsync(foreign, HttpStatusCode.BadRequest);
        Assert.Equal("customer_not_found", foreignError.Code);

        var otherBusinessPrices = await TestData.LastPricesAsync(ownerB);
        Assert.DoesNotContain(otherBusinessPrices, price => price.ItemId == item.Id);
    }
}
