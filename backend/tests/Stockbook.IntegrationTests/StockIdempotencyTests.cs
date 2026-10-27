using System.Net;
using Npgsql;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class StockIdempotencyTests
{
    private readonly IntegrationFixture _fixture;

    public StockIdempotencyTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Receive_and_adjust_replay_once_and_conflict_on_a_changed_body()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");

        var receiveKey = Guid.NewGuid().ToString();
        var receiveBody = new { itemId = item.Id, quantity = 10m, unit = "kg", note = "delivery" };

        var first = await TestApi.PostAsync(owner, "/api/stock/receive", receiveBody, receiveKey);
        var replay = await TestApi.PostAsync(owner, "/api/stock/receive", receiveBody, receiveKey);
        Assert.Equal(HttpStatusCode.NoContent, first.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, replay.StatusCode);
        Assert.Equal(10, (await TestData.ItemAsync(owner, item.Id)).Balance);
        Assert.Equal(1, await MovementCount(item.Id));

        var conflict = await TestApi.PostAsync(owner, "/api/stock/receive", new
        {
            itemId = item.Id,
            quantity = 11m,
            unit = "kg",
            note = "delivery"
        }, receiveKey);
        var conflictError = await TestApi.ErrorAsync(conflict, HttpStatusCode.Conflict);
        Assert.Equal("idempotency_conflict", conflictError.Code);
        Assert.Equal(10, (await TestData.ItemAsync(owner, item.Id)).Balance);
        Assert.Equal(1, await MovementCount(item.Id));

        var adjustKey = Guid.NewGuid().ToString();
        var adjustBody = new
        {
            itemId = item.Id,
            quantity = -2m,
            unit = "kg",
            reason = "damaged bags"
        };
        var adjustFirst = await TestApi.PostAsync(owner, "/api/stock/adjust", adjustBody, adjustKey);
        var adjustReplay = await TestApi.PostAsync(owner, "/api/stock/adjust", adjustBody, adjustKey);
        Assert.Equal(HttpStatusCode.NoContent, adjustFirst.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, adjustReplay.StatusCode);
        Assert.Equal(8, (await TestData.ItemAsync(owner, item.Id)).Balance);
        Assert.Equal(2, await MovementCount(item.Id));

        // The same key is scoped to the operation: receiving and adjusting are independent.
        var sharedKey = Guid.NewGuid().ToString();
        var sharedReceive = await TestApi.PostAsync(owner, "/api/stock/receive", new
        {
            itemId = item.Id,
            quantity = 1m,
            unit = "kg",
            note = (string?)null
        }, sharedKey);
        var sharedAdjust = await TestApi.PostAsync(owner, "/api/stock/adjust", new
        {
            itemId = item.Id,
            quantity = -1m,
            unit = "kg",
            reason = "same key, different operation"
        }, sharedKey);
        Assert.Equal(HttpStatusCode.NoContent, sharedReceive.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, sharedAdjust.StatusCode);
        Assert.Equal(8, (await TestData.ItemAsync(owner, item.Id)).Balance);
        Assert.Equal(4, await MovementCount(item.Id));

        var cached = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "IdempotencyKeys" WHERE "Key" IN (@receive, @adjust, @shared)""",
            new NpgsqlParameter("receive", receiveKey),
            new NpgsqlParameter("adjust", adjustKey),
            new NpgsqlParameter("shared", sharedKey));
        Assert.Equal(4, cached);
    }

    [Fact]
    public async Task Concurrent_receive_retries_with_one_key_move_stock_once()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        var key = Guid.NewGuid().ToString();
        var body = new { itemId = item.Id, quantity = 10m, unit = "kg", note = "concurrent" };

        var responses = await Task.WhenAll(
            TestApi.PostAsync(owner, "/api/stock/receive", body, key),
            TestApi.PostAsync(owner, "/api/stock/receive", body, key));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.NoContent, r.StatusCode));
        Assert.Equal(10, (await TestData.ItemAsync(owner, item.Id)).Balance);
        Assert.Equal(1, await MovementCount(item.Id));

        var cached = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "IdempotencyKeys" WHERE "Operation" = 'stock.receive' AND "Key" = @key""",
            new NpgsqlParameter("key", key));
        Assert.Equal(1, cached);
    }

    private async Task<long> MovementCount(Guid itemId) =>
        await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "StockMovements" WHERE "ItemId" = @id""",
            new NpgsqlParameter("id", itemId));
}
