using System.Net;
using Npgsql;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class CostingIntegrationTests
{
    private readonly IntegrationFixture _fixture;

    public CostingIntegrationTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Multi_line_receipt_converts_units_sets_average_and_freezes_sale_cost()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var cement = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));
        var bolts = await TestData.CreateItemAsync(owner, baseUnit: "pcs");
        var supplier = $"Supplier {Guid.NewGuid():N}";
        var reference = $"GRN-{Guid.NewGuid():N}";

        var response = await TestApi.PostAsync(owner, "/api/stock/receipts", new
        {
            supplierName = supplier,
            documentRef = reference,
            lines = new object[]
            {
                new
                {
                    itemId = cement.Id, quantity = 40m, unit = "bag",
                    unitCost = 650m, sellingPrice = 800m, updatePrice = true
                },
                new
                {
                    itemId = bolts.Id, quantity = 3m, unit = "pcs",
                    unitCost = 12.5m, sellingPrice = (decimal?)null, updatePrice = false
                }
            }
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var receipt = await TestApi.SuccessAsync<ReceiptResponseDto>(response);
        Assert.Equal(supplier, receipt.SupplierName);
        Assert.Equal(reference, receipt.DocumentRef);
        Assert.Equal(2, receipt.Lines.Count);

        var cementLine = Assert.Single(receipt.Lines, l => l.ItemId == cement.Id);
        Assert.Equal(2000m, cementLine.BaseQuantity);
        Assert.Equal(13m, cementLine.UnitCostPerBase);
        Assert.Equal(650m, cementLine.UnitCost);
        Assert.Equal(800m, cementLine.SellingPrice);

        var boltsLine = Assert.Single(receipt.Lines, l => l.ItemId == bolts.Id);
        Assert.Equal(3m, boltsLine.BaseQuantity);
        Assert.Equal(12.5m, boltsLine.UnitCostPerBase);

        var cementAfter = await TestData.ItemAsync(owner, cement.Id);
        Assert.Equal(2000m, cementAfter.Balance);
        Assert.Equal(13m, cementAfter.AverageCostPerBase);
        Assert.Equal(13m, cementAfter.LastCostPerBase);
        Assert.Equal(26000m, cementAfter.StockValue);

        var boltsAfter = await TestData.ItemAsync(owner, bolts.Id);
        Assert.Equal(12.5m, boltsAfter.AverageCostPerBase);
        Assert.Equal(37.5m, boltsAfter.StockValue);

        var prices = await TestData.PricesAsync(owner);
        var cementPrices = Assert.Single(prices, p => p.Id == cement.Id);
        var bagPrice = Assert.Single(cementPrices.Prices);
        Assert.Equal("bag", bagPrice.UnitName);
        Assert.Equal(800m, bagPrice.Price);

        var historyCount = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "ItemPriceHistories" WHERE "ItemId" = @id""",
            new NpgsqlParameter("id", cement.Id));
        Assert.Equal(1, historyCount);
        var historyStartedNull = await _fixture.ScalarAsync<long>(
            """
            SELECT count(*) FROM "ItemPriceHistories"
            WHERE "ItemId" = @id AND "OldPrice" IS NULL AND "NewPrice" = 800
            """,
            new NpgsqlParameter("id", cement.Id));
        Assert.Equal(1, historyStartedNull);

        var movements = await TestData.StockMovementsAsync(owner, $"itemId={cement.Id}");
        var received = Assert.Single(movements.Movements);
        Assert.Equal("Received", received.Type);
        Assert.Equal(13m, received.UnitCost);
        Assert.Equal(supplier, received.SupplierName);
        Assert.Equal(reference, received.DocumentRef);

        var customer = await TestData.CreateCustomerAsync(owner);
        var invoice = await TestData.CreateInvoiceAsync(
            owner, "Cash", customer.Id, cement.Id, "bag", 2, 1000,
            paymentMethod: "Cash");

        var costPerBase = await _fixture.ScalarAsync<decimal>(
            """SELECT "CostPerBaseUnit" FROM "InvoiceLine" WHERE "InvoiceId" = @id""",
            new NpgsqlParameter("id", invoice.Id));
        var lineCost = await _fixture.ScalarAsync<decimal>(
            """SELECT "LineCost" FROM "InvoiceLine" WHERE "InvoiceId" = @id""",
            new NpgsqlParameter("id", invoice.Id));
        Assert.Equal(13m, costPerBase);
        Assert.Equal(1300m, lineCost);

        // A later receipt changes the current average, never the frozen sale snapshot.
        await TestData.ReceiveStockAsync(owner, cement.Id, 20, "bag", unitCost: 1300);
        var afterLaterReceipt = await TestData.ItemAsync(owner, cement.Id);
        Assert.Equal(2900m, afterLaterReceipt.Balance);
        Assert.Equal(17.482759m, afterLaterReceipt.AverageCostPerBase);

        var frozenCost = await _fixture.ScalarAsync<decimal>(
            """SELECT "CostPerBaseUnit" FROM "InvoiceLine" WHERE "InvoiceId" = @id""",
            new NpgsqlParameter("id", invoice.Id));
        var frozenLineCost = await _fixture.ScalarAsync<decimal>(
            """SELECT "LineCost" FROM "InvoiceLine" WHERE "InvoiceId" = @id""",
            new NpgsqlParameter("id", invoice.Id));
        Assert.Equal(13m, frozenCost);
        Assert.Equal(1300m, frozenLineCost);
    }

    [Fact]
    public async Task Pending_cost_is_completed_by_accountant_and_replays_the_average()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");

        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 100, unitCost: 10);

        var supplier = $"Supplier {Guid.NewGuid():N}";
        var reference = $"GRN-{Guid.NewGuid():N}";
        var pendingReceipt = await TestData.CreateReceiptAsync(owner, new
        {
            supplierName = supplier,
            documentRef = reference,
            lines = new object[]
            {
                new { itemId = item.Id, quantity = 50m, unit = "kg" }
            }
        });
        var pendingMovementId = Assert.Single(pendingReceipt.Lines).Id;

        var pendingForAccountant = await TestData.PendingCostsAsync(accountant);
        var pendingRow = Assert.Single(pendingForAccountant, p => p.ItemId == item.Id);
        Assert.Equal(50m, pendingRow.Quantity);
        Assert.Equal(50m, pendingRow.QuantityBase);
        Assert.Equal("kg", pendingRow.Unit);
        Assert.Equal("kg", pendingRow.BaseUnit);
        Assert.Equal(supplier, pendingRow.SupplierName);
        Assert.Equal(reference, pendingRow.DocumentRef);
        Assert.Null(pendingRow.UnitCost);

        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.GetAsync(warehouse, "/api/stock/pending-costs")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.GetAsync(sales, "/api/stock/pending-costs")).StatusCode);

        var deniedCompletion = await TestApi.PatchAsync(
            warehouse, $"/api/stock/movements/{pendingMovementId}/cost",
            new { unitCost = 16m, unit = "kg" });
        var deniedError = await TestApi.ErrorAsync(deniedCompletion, HttpStatusCode.Forbidden);
        Assert.Equal("forbidden", deniedError.Code);

        // A receipt without a cost only adds stock; the average is unchanged.
        Assert.Equal(10m, (await TestData.ItemAsync(owner, item.Id)).AverageCostPerBase);

        var customer = await TestData.CreateCustomerAsync(owner);
        var invoice = await TestData.CreateInvoiceAsync(
            owner, "Cash", customer.Id, item.Id, "kg", 10, 20,
            paymentMethod: "Cash");
        Assert.Equal(100m, await SnapshotLineCost(invoice.Id));

        var completed = await TestData.SetMovementCostAsync(
            accountant, pendingMovementId, 16, "kg");
        Assert.Equal(16m, completed.UnitCostPerBase);
        Assert.Equal(12m, completed.AverageCostPerBase);
        Assert.Equal(12m, (await TestData.ItemAsync(owner, item.Id)).AverageCostPerBase);

        var afterCompletion = await TestData.PendingCostsAsync(owner);
        Assert.DoesNotContain(afterCompletion, p => p.Id == pendingMovementId);

        // The sale snapshot was frozen before the completion and must not move.
        Assert.Equal(10m, await SnapshotCostPerBase(invoice.Id));
        Assert.Equal(100m, await SnapshotLineCost(invoice.Id));

        var repeat = await TestApi.PatchAsync(
            owner, $"/api/stock/movements/{pendingMovementId}/cost",
            new { unitCost = 16m, unit = "kg" });
        Assert.Equal("cost_already_set",
            (await TestApi.ErrorAsync(repeat, HttpStatusCode.Conflict)).Code);

        var soldMovement = Assert.Single(
            (await TestData.StockMovementsAsync(owner, $"itemId={item.Id}")).Movements,
            m => m.Type == "Sold");
        var notAReceipt = await TestApi.PatchAsync(
            owner, $"/api/stock/movements/{soldMovement.Id}/cost",
            new { unitCost = 5m, unit = "kg" });
        Assert.Equal("not_a_receipt",
            (await TestApi.ErrorAsync(notAReceipt, HttpStatusCode.Conflict)).Code);

        // A void reversal and an adjustment move stock only, never the average.
        var voidResponse = await TestApi.PostAsync(
            owner, $"/api/invoices/{invoice.Id}/void", new { reason = "Returned" });
        Assert.Equal(HttpStatusCode.OK, voidResponse.StatusCode);
        Assert.Equal(12m, (await TestData.ItemAsync(owner, item.Id)).AverageCostPerBase);

        await TestData.AdjustStockAsync(owner, item.Id, -5, "kg", "damage");
        Assert.Equal(12m, (await TestData.ItemAsync(owner, item.Id)).AverageCostPerBase);

        await TestData.ReceiveStockAsync(owner, item.Id, 100, unitCost: 22);
        var afterLaterReceipt = await TestData.ItemAsync(owner, item.Id);
        Assert.Equal(16.081633m, afterLaterReceipt.AverageCostPerBase);
        Assert.Equal(10m, await SnapshotCostPerBase(invoice.Id));
        Assert.Equal(100m, await SnapshotLineCost(invoice.Id));
    }

    [Fact]
    public async Task Multi_line_receipt_is_all_or_nothing()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);
        var missingItemId = Guid.NewGuid();

        var unknownItem = await TestApi.PostAsync(owner, "/api/stock/receipts", new
        {
            documentRef = "ALL-OR-NOTHING-1",
            lines = new object[]
            {
                new { itemId = item.Id, quantity = 10m, unit = "kg", unitCost = 5m },
                new { itemId = missingItemId, quantity = 5m, unit = "kg", unitCost = 5m }
            }
        });
        Assert.Equal("item_not_found",
            (await TestApi.ErrorAsync(unknownItem, HttpStatusCode.BadRequest)).Code);
        Assert.Empty((await TestData.StockMovementsAsync(owner, $"itemId={item.Id}")).Movements);

        var badUnit = await TestApi.PostAsync(owner, "/api/stock/receipts", new
        {
            documentRef = "ALL-OR-NOTHING-2",
            lines = new object[]
            {
                new { itemId = item.Id, quantity = 10m, unit = "kg", unitCost = 5m },
                new { itemId = item.Id, quantity = 1m, unit = "box", unitCost = 5m }
            }
        });
        Assert.Equal("invalid_unit",
            (await TestApi.ErrorAsync(badUnit, HttpStatusCode.BadRequest)).Code);
        Assert.Empty((await TestData.StockMovementsAsync(owner, $"itemId={item.Id}")).Movements);

        var zeroQuantity = await TestApi.PostAsync(owner, "/api/stock/receipts", new
        {
            lines = new object[] { new { itemId = item.Id, quantity = 0m, unit = "kg" } }
        });
        Assert.Equal("validation_error",
            (await TestApi.ErrorAsync(zeroQuantity, HttpStatusCode.BadRequest)).Code);

        var noLines = await TestApi.PostAsync(owner, "/api/stock/receipts", new
        {
            lines = Array.Empty<object>()
        });
        Assert.Equal("validation_error",
            (await TestApi.ErrorAsync(noLines, HttpStatusCode.BadRequest)).Code);

        var unchanged = await TestData.ItemAsync(owner, item.Id);
        Assert.Equal(0m, unchanged.Balance);
        Assert.Null(unchanged.AverageCostPerBase);
    }

    [Fact]
    public async Task Multi_line_receipt_replays_idempotently_and_rejects_a_reused_key()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);
        var key = $"receipt-{Guid.NewGuid():N}";
        var body = new
        {
            supplierName = "Replay Supplier",
            documentRef = "REPLAY-1",
            lines = new object[] { new { itemId = item.Id, quantity = 10m, unit = "kg", unitCost = 7m } }
        };

        var first = await TestApi.PostAsync(owner, "/api/stock/receipts", body, key);
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        var firstBody = await TestApi.SuccessAsync<ReceiptResponseDto>(first);

        var replay = await TestApi.PostAsync(owner, "/api/stock/receipts", body, key);
        Assert.Equal(HttpStatusCode.Created, replay.StatusCode);
        var replayBody = await TestApi.SuccessAsync<ReceiptResponseDto>(replay);
        Assert.Equal(
            Assert.Single(firstBody.Lines).Id,
            Assert.Single(replayBody.Lines).Id);

        var afterReplay = await TestData.ItemAsync(owner, item.Id);
        Assert.Equal(10m, afterReplay.Balance);
        Assert.Equal(7m, afterReplay.AverageCostPerBase);
        Assert.Single(
            (await TestData.StockMovementsAsync(owner, $"itemId={item.Id}")).Movements);

        var reused = await TestApi.PostAsync(owner, "/api/stock/receipts", new
        {
            documentRef = "REPLAY-2",
            lines = new object[] { new { itemId = item.Id, quantity = 1m, unit = "kg" } }
        }, key);
        Assert.Equal("idempotency_conflict",
            (await TestApi.ErrorAsync(reused, HttpStatusCode.Conflict)).Code);
        Assert.Equal(10m, (await TestData.ItemAsync(owner, item.Id)).Balance);
    }

    [Fact]
    public async Task Warehouse_can_receive_without_money_fields_but_cannot_send_them()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");
        var item = await TestData.CreateItemAsync(owner);

        var withCost = await TestApi.PostAsync(warehouse, "/api/stock/receipts", new
        {
            lines = new object[] { new { itemId = item.Id, quantity = 5m, unit = "kg", unitCost = 3m } }
        });
        Assert.Equal("forbidden",
            (await TestApi.ErrorAsync(withCost, HttpStatusCode.Forbidden)).Code);

        var withPrice = await TestApi.PostAsync(warehouse, "/api/stock/receipts", new
        {
            lines = new object[]
            {
                new { itemId = item.Id, quantity = 5m, unit = "kg", sellingPrice = 9m }
            }
        });
        Assert.Equal("forbidden",
            (await TestApi.ErrorAsync(withPrice, HttpStatusCode.Forbidden)).Code);

        var withUpdatePrice = await TestApi.PostAsync(warehouse, "/api/stock/receipts", new
        {
            lines = new object[]
            {
                new { itemId = item.Id, quantity = 5m, unit = "kg", sellingPrice = 9m, updatePrice = true }
            }
        });
        Assert.Equal("forbidden",
            (await TestApi.ErrorAsync(withUpdatePrice, HttpStatusCode.Forbidden)).Code);

        var plain = await TestApi.PostAsync(warehouse, "/api/stock/receipts", new
        {
            lines = new object[] { new { itemId = item.Id, quantity = 5m, unit = "kg" } }
        });
        Assert.Equal(HttpStatusCode.Created, plain.StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PostAsync(sales, "/api/stock/receipts", new
            {
                lines = new object[] { new { itemId = item.Id, quantity = 1m, unit = "kg" } }
            })).StatusCode);

        var after = await TestData.ItemAsync(owner, item.Id);
        Assert.Equal(5m, after.Balance);
        Assert.Null(after.AverageCostPerBase);
        Assert.Single((await TestData.StockMovementsAsync(owner, $"itemId={item.Id}")).Movements);
    }

    [Fact]
    public async Task Concurrent_receipts_on_one_item_keep_the_average_consistent()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);

        var first = TestApi.PostAsync(owner, "/api/stock/receipts", new
        {
            documentRef = "CONCURRENT-1",
            lines = new object[] { new { itemId = item.Id, quantity = 100m, unit = "kg", unitCost = 10m } }
        });
        var second = TestApi.PostAsync(owner, "/api/stock/receipts", new
        {
            documentRef = "CONCURRENT-2",
            lines = new object[] { new { itemId = item.Id, quantity = 50m, unit = "kg", unitCost = 16m } }
        });

        var responses = await Task.WhenAll(first, second);
        foreach (var response in responses)
        {
            Assert.True(
                response.StatusCode == HttpStatusCode.Created,
                $"Expected Created but got {(int)response.StatusCode}: {await TestApi.BodyAsync(response)}");
        }

        var after = await TestData.ItemAsync(owner, item.Id);
        Assert.Equal(150m, after.Balance);
        Assert.Equal(12m, after.AverageCostPerBase);
        Assert.Equal(2, (await TestData.StockMovementsAsync(owner, $"itemId={item.Id}")).Movements.Count);
    }

    [Fact]
    public async Task Legacy_receive_endpoint_also_converts_cost_to_the_base_unit()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));

        await TestData.ReceiveStockAsync(owner, item.Id, 1, "bag", unitCost: 650);

        var after = await TestData.ItemAsync(owner, item.Id);
        Assert.Equal(50m, after.Balance);
        Assert.Equal(13m, after.AverageCostPerBase);
        Assert.Equal(13m, after.LastCostPerBase);

        var movement = Assert.Single(
            (await TestData.StockMovementsAsync(owner, $"itemId={item.Id}")).Movements);
        Assert.Equal(13m, movement.UnitCost);
    }

    private async Task<decimal> SnapshotCostPerBase(Guid invoiceId) =>
        await _fixture.ScalarAsync<decimal>(
            """SELECT "CostPerBaseUnit" FROM "InvoiceLine" WHERE "InvoiceId" = @id""",
            new NpgsqlParameter("id", invoiceId));

    private async Task<decimal> SnapshotLineCost(Guid invoiceId) =>
        await _fixture.ScalarAsync<decimal>(
            """SELECT "LineCost" FROM "InvoiceLine" WHERE "InvoiceId" = @id""",
            new NpgsqlParameter("id", invoiceId));
}
