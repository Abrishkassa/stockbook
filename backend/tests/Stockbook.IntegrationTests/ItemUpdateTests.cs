using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class ItemUpdateTests
{
    private readonly IntegrationFixture _fixture;

    public ItemUpdateTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Base_unit_is_locked_after_the_first_stock_movement()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var used = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, used.Id, 10, "kg");

        var blocked = await TestApi.PatchAsync(owner, $"/api/items/{used.Id}",
            new { baseUnit = "pcs" });
        var error = await TestApi.ErrorAsync(blocked, HttpStatusCode.Conflict);
        Assert.Equal("base_unit_locked", error.Code);

        var untouched = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        var changed = await TestApi.PatchAsync(owner, $"/api/items/{untouched.Id}",
            new { baseUnit = "pcs" });
        var item = await TestApi.SuccessAsync<ItemDto>(changed);
        Assert.Equal("pcs", item.BaseUnit);
    }

    [Fact]
    public async Task Changing_a_selling_unit_factor_does_not_rewrite_old_invoice_lines()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));
        await TestData.ReceiveStockAsync(owner, item.Id, 10, "bag");

        var first = await TestData.CreateInvoiceAsync(
            owner, "Cash", null, item.Id, "bag", 2, 1000);
        var firstDetail = await TestData.InvoiceAsync(owner, first.Id);
        var firstLine = Assert.Single(firstDetail.Lines);
        Assert.Equal(50, firstLine.FactorToBase);
        Assert.Equal(100, firstLine.BaseQuantity);
        Assert.Equal(2000, firstLine.LineTotal);

        var updated = await TestApi.PatchAsync(owner, $"/api/items/{item.Id}", new
        {
            sellingUnits = new[] { new { unitName = "bag", factorToBase = 40m } }
        });
        var updatedItem = await TestApi.SuccessAsync<ItemDto>(updated);
        Assert.Equal(40, Assert.Single(updatedItem.SellingUnits).FactorToBase);

        // The historical line is a snapshot; it still says 50.
        var oldDetail = await TestData.InvoiceAsync(owner, first.Id);
        Assert.Equal(50, Assert.Single(oldDetail.Lines).FactorToBase);
        Assert.Equal(100, Assert.Single(oldDetail.Lines).BaseQuantity);

        // New sales use the new factor.
        var second = await TestData.CreateInvoiceAsync(
            owner, "Cash", null, item.Id, "bag", 2, 1000);
        var secondLine = Assert.Single((await TestData.InvoiceAsync(owner, second.Id)).Lines);
        Assert.Equal(40, secondLine.FactorToBase);
        Assert.Equal(80, secondLine.BaseQuantity);
    }

    [Fact]
    public async Task Item_list_reports_selling_units_balance_and_low_stock()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", reorderLevel: 100, sellingUnits: ("bag", 50));
        await TestData.ReceiveStockAsync(owner, item.Id, 1, "bag");

        var items = await TestApi.SuccessAsync<ItemDto[]>(
            await TestApi.GetAsync(owner, "/api/items"));
        var listed = Assert.Single(items, i => i.Id == item.Id);
        Assert.Equal(50, listed.Balance);
        Assert.True(listed.IsLow);
        Assert.Equal("bag", Assert.Single(listed.SellingUnits).UnitName);
        Assert.Equal(50, Assert.Single(listed.SellingUnits).FactorToBase);
    }
}
