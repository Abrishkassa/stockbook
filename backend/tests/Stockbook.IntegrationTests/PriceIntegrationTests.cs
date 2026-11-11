using System.Net;
using Npgsql;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class PriceIntegrationTests
{
    private readonly IntegrationFixture _fixture;

    public PriceIntegrationTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Owner_sets_prices_and_every_write_appends_history()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");

        var item = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));

        var first = await TestData.SetPricesAsync(owner, item.Id, new
        {
            prices = new object[]
            {
                new { unitName = "bag", price = 123.45678m },
                new { unitName = "KG", price = 2.34565m }
            }
        });
        Assert.Equal(2, first.Prices.Count);
        Assert.Equal(123.4568m, Assert.Single(first.Prices, p => p.UnitName == "bag").Price);
        Assert.Equal(2.3457m, Assert.Single(first.Prices, p => p.UnitName == "kg").Price);

        var listed = Assert.Single(await TestData.PricesAsync(owner), p => p.Id == item.Id);
        Assert.Equal(2, listed.Prices.Count);

        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.GetAsync(sales, "/api/prices")).StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.GetAsync(accountant, "/api/prices")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.GetAsync(warehouse, "/api/prices")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PutAsync(sales, $"/api/prices/{item.Id}",
                new { prices = new[] { new { unitName = "bag", price = 1m } } })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PutAsync(accountant, $"/api/prices/{item.Id}",
                new { prices = new[] { new { unitName = "bag", price = 1m } } })).StatusCode);

        Assert.Equal(2, await HistoryCount(item.Id));

        // Writing the same price again is still an auditable event.
        await TestData.SetPricesAsync(owner, item.Id, new
        {
            prices = new[] { new { unitName = "bag", price = 123.4568m } }
        });
        Assert.Equal(3, await HistoryCount(item.Id));
        var lastBagHistory = await _fixture.ScalarAsync<decimal>(
            """
            SELECT "NewPrice" FROM "ItemPriceHistories"
            WHERE "ItemId" = @id AND "UnitName" = 'bag'
            ORDER BY "ChangedAt" DESC, "Id" DESC
            LIMIT 1
            """,
            new NpgsqlParameter("id", item.Id));
        Assert.Equal(123.4568m, lastBagHistory);
        var unchangedOldPrice = await _fixture.ScalarAsync<decimal>(
            """
            SELECT "OldPrice" FROM "ItemPriceHistories"
            WHERE "ItemId" = @id AND "UnitName" = 'bag'
            ORDER BY "ChangedAt" DESC, "Id" DESC
            LIMIT 1
            """,
            new NpgsqlParameter("id", item.Id));
        Assert.Equal(123.4568m, unchangedOldPrice);

        var duplicateUnit = await TestApi.PutAsync(owner, $"/api/prices/{item.Id}", new
        {
            prices = new object[]
            {
                new { unitName = "bag", price = 10m },
                new { unitName = "BAG", price = 11m }
            }
        });
        Assert.Equal("validation_error",
            (await TestApi.ErrorAsync(duplicateUnit, HttpStatusCode.BadRequest)).Code);
        Assert.Equal(3, await HistoryCount(item.Id));

        var invalidUnit = await TestApi.PutAsync(owner, $"/api/prices/{item.Id}", new
        {
            prices = new object[]
            {
                new { unitName = "kg", price = 3m },
                new { unitName = "box", price = 99m }
            }
        });
        Assert.Equal("invalid_unit",
            (await TestApi.ErrorAsync(invalidUnit, HttpStatusCode.BadRequest)).Code);
        Assert.Equal(3, await HistoryCount(item.Id));

        var stillListed = Assert.Single(await TestData.PricesAsync(owner), p => p.Id == item.Id);
        Assert.Equal(2.3457m, Assert.Single(stillListed.Prices, p => p.UnitName == "kg").Price);
    }

    [Fact]
    public async Task Bulk_percent_change_rounds_to_cents_and_is_tenant_isolated()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var ownerB = await _fixture.ClientForAsync("owner-b@test.local");

        var item = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));
        await TestData.SetPricesAsync(owner, item.Id, new
        {
            prices = new object[]
            {
                new { unitName = "kg", price = 10.01m },
                new { unitName = "bag", price = 100m }
            }
        });

        var bulk = await TestData.BulkPricesAsync(owner, new
        {
            itemIds = new[] { item.Id },
            percent = 7.5m
        });
        Assert.Equal(2, bulk.Updated);
        Assert.Equal(10.76m, Assert.Single(bulk.Prices, p => p.UnitName == "kg").NewPrice);
        Assert.Equal(107.50m, Assert.Single(bulk.Prices, p => p.UnitName == "bag").NewPrice);

        var after = Assert.Single(await TestData.PricesAsync(owner), p => p.Id == item.Id);
        Assert.Equal(10.76m, Assert.Single(after.Prices, p => p.UnitName == "kg").Price);
        Assert.Equal(107.50m, Assert.Single(after.Prices, p => p.UnitName == "bag").Price);
        Assert.Equal(4, await HistoryCount(item.Id));

        var negative = await TestApi.PostAsync(owner, "/api/prices/bulk", new
        {
            itemIds = new[] { item.Id },
            percent = -200m
        });
        var negativeError = await TestApi.ErrorAsync(
            negative, HttpStatusCode.BadRequest);
        Assert.Equal("validation_error", negativeError.Code);
        Assert.Equal("percent", negativeError.Field);
        Assert.Equal(4, await HistoryCount(item.Id));

        var afterFailure = Assert.Single(await TestData.PricesAsync(owner), p => p.Id == item.Id);
        Assert.Equal(10.76m, Assert.Single(afterFailure.Prices, p => p.UnitName == "kg").Price);

        // Another tenant can neither read nor write these prices.
        Assert.DoesNotContain(await TestData.PricesAsync(ownerB), p => p.Id == item.Id);
        Assert.Equal(HttpStatusCode.NotFound,
            (await TestApi.PutAsync(ownerB, $"/api/prices/{item.Id}",
                new { prices = new[] { new { unitName = "kg", price = 1m } } })).StatusCode);
        var foreignBulk = await TestApi.PostAsync(ownerB, "/api/prices/bulk", new
        {
            itemIds = new[] { item.Id },
            percent = 10m
        });
        Assert.Equal("item_not_found",
            (await TestApi.ErrorAsync(foreignBulk, HttpStatusCode.BadRequest)).Code);
    }

    [Fact]
    public async Task Explicit_bulk_prices_are_atomic_and_reject_duplicates()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));

        await TestData.SetPricesAsync(owner, item.Id, new
        {
            prices = new[] { new { unitName = "kg", price = 5m } }
        });
        Assert.Equal(1, await HistoryCount(item.Id));

        var invalid = await TestApi.PostAsync(owner, "/api/prices/bulk", new object[]
        {
            new { itemId = item.Id, unitName = "kg", price = 6m },
            new { itemId = item.Id, unitName = "bag", price = -1m }
        });
        Assert.Equal("validation_error",
            (await TestApi.ErrorAsync(invalid, HttpStatusCode.BadRequest)).Code);
        Assert.Equal(1, await HistoryCount(item.Id));
        var unchanged = Assert.Single(await TestData.PricesAsync(owner), p => p.Id == item.Id);
        Assert.Equal(5m, Assert.Single(unchanged.Prices).Price);

        var duplicate = await TestApi.PostAsync(owner, "/api/prices/bulk", new object[]
        {
            new { itemId = item.Id, unitName = "kg", price = 6m },
            new { itemId = item.Id, unitName = "KG", price = 7m }
        });
        Assert.Equal("validation_error",
            (await TestApi.ErrorAsync(duplicate, HttpStatusCode.BadRequest)).Code);
        Assert.Equal(1, await HistoryCount(item.Id));

        var valid = await TestData.BulkPricesAsync(owner, new object[]
        {
            new { itemId = item.Id, unitName = "kg", price = 6m },
            new { itemId = item.Id, unitName = "bag", price = 50m }
        });
        Assert.Equal(2, valid.Updated);

        var after = Assert.Single(await TestData.PricesAsync(owner), p => p.Id == item.Id);
        Assert.Equal(6m, Assert.Single(after.Prices, p => p.UnitName == "kg").Price);
        Assert.Equal(50m, Assert.Single(after.Prices, p => p.UnitName == "bag").Price);
        Assert.Equal(3, await HistoryCount(item.Id));
    }

    private async Task<long> HistoryCount(Guid itemId) =>
        await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "ItemPriceHistories" WHERE "ItemId" = @id""",
            new NpgsqlParameter("id", itemId));
}
