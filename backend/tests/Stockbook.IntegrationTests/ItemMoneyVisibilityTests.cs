using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class ItemMoneyVisibilityTests
{
    private readonly IntegrationFixture _fixture;

    public ItemMoneyVisibilityTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Cost_and_stock_value_are_owner_only_prices_are_wider()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");

        var item = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));
        await TestData.ReceiveStockAsync(owner, item.Id, 100, unitCost: 12.345678m);
        await TestData.SetPricesAsync(owner, item.Id, new
        {
            prices = new object[]
            {
                new { unitName = "kg", price = 16m },
                new { unitName = "bag", price = 800m }
            }
        });

        var ownerItem = await TestData.ItemAsync(owner, item.Id);
        Assert.Equal(12.345678m, ownerItem.AverageCostPerBase);
        Assert.Equal(12.345678m, ownerItem.LastCostPerBase);
        Assert.Equal(1234.57m, ownerItem.StockValue);
        Assert.Equal(2, ownerItem.Prices!.Count);

        var salesResponse = await TestApi.GetAsync(sales, $"/api/items/{item.Id}");
        Assert.Equal(HttpStatusCode.OK, salesResponse.StatusCode);
        var salesJson = await TestApi.BodyAsync(salesResponse);
        Assert.Contains("\"prices\"", salesJson);
        Assert.DoesNotContain("\"averageCostPerBase\"", salesJson);
        Assert.DoesNotContain("\"lastCostPerBase\"", salesJson);
        Assert.DoesNotContain("\"stockValue\"", salesJson);

        var accountantResponse = await TestApi.GetAsync(
            accountant, $"/api/items/{item.Id}");
        var accountantJson = await TestApi.BodyAsync(accountantResponse);
        Assert.Contains("\"prices\"", accountantJson);
        Assert.DoesNotContain("\"averageCostPerBase\"", accountantJson);
        Assert.DoesNotContain("\"stockValue\"", accountantJson);

        var warehouseResponse = await TestApi.GetAsync(warehouse, $"/api/items/{item.Id}");
        var warehouseJson = await TestApi.BodyAsync(warehouseResponse);
        Assert.DoesNotContain("\"prices\"", warehouseJson);
        Assert.DoesNotContain("\"averageCostPerBase\"", warehouseJson);
        Assert.DoesNotContain("\"lastCostPerBase\"", warehouseJson);
        Assert.DoesNotContain("\"stockValue\"", warehouseJson);

        var salesListJson = await TestApi.BodyAsync(
            await TestApi.GetAsync(sales, "/api/items"));
        Assert.Contains("\"prices\"", salesListJson);
        Assert.DoesNotContain("\"averageCostPerBase\"", salesListJson);
        Assert.DoesNotContain("\"stockValue\"", salesListJson);

        var warehouseListJson = await TestApi.BodyAsync(
            await TestApi.GetAsync(warehouse, "/api/items"));
        Assert.DoesNotContain("\"prices\"", warehouseListJson);
        Assert.DoesNotContain("\"averageCostPerBase\"", warehouseListJson);
        Assert.DoesNotContain("\"lastCostPerBase\"", warehouseListJson);
        Assert.DoesNotContain("\"stockValue\"", warehouseListJson);

        var warehouseItem = await TestData.ItemAsync(warehouse, item.Id);
        Assert.Null(warehouseItem.AverageCostPerBase);
        Assert.Null(warehouseItem.LastCostPerBase);
        Assert.Null(warehouseItem.StockValue);
        Assert.Null(warehouseItem.Prices);

        var salesItem = await TestData.ItemAsync(sales, item.Id);
        Assert.Null(salesItem.AverageCostPerBase);
        Assert.Null(salesItem.StockValue);
        Assert.Equal(2, salesItem.Prices!.Count);
    }

    [Fact]
    public async Task Item_without_cost_has_null_stock_value_for_owner()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");
        var item = await TestData.CreateItemAsync(owner);

        var detail = await TestData.ItemAsync(owner, item.Id);
        Assert.Null(detail.AverageCostPerBase);
        Assert.Null(detail.LastCostPerBase);
        Assert.Null(detail.StockValue);

        var json = await TestApi.BodyAsync(
            await TestApi.GetAsync(owner, $"/api/items/{item.Id}"));
        Assert.Contains("\"stockValue\":null", json);

        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.GetAsync(warehouse, "/api/items")).StatusCode);
    }
}
