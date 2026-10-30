using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class StockTracingTests
{
    private readonly IntegrationFixture _fixture;

    public StockTracingTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Owner_receipt_stores_supplier_reference_and_cost_and_bin_card_shows_trace()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);
        var supplier = $"Supplier {Guid.NewGuid():N}";
        var reference = $"GRN-{Guid.NewGuid():N}";

        await TestData.ReceiveStockAsync(
            owner, item.Id, 10, supplierName: supplier,
            documentRef: reference, unitCost: 8.25m);

        var card = await TestData.BinCardAsync(owner, item.Id);
        var entry = Assert.Single(card);
        Assert.Equal(supplier, entry.SupplierName);
        Assert.Equal(reference, entry.DocumentRef);

        var movements = await TestData.StockMovementsAsync(
            owner, $"itemId={item.Id}");
        var row = Assert.Single(movements.Movements);
        Assert.Equal("Received", row.Type);
        Assert.Equal(supplier, row.SupplierName);
        Assert.Equal(reference, row.DocumentRef);
        Assert.Equal(8.25m, row.UnitCost);
        Assert.Equal("kg", row.Unit);
    }

    [Fact]
    public async Task Warehouse_receipt_with_a_unit_cost_is_rejected_but_a_plain_receipt_is_allowed()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");
        var item = await TestData.CreateItemAsync(owner);

        var denied = await TestApi.PostAsync(warehouse, "/api/stock/receive", new
        {
            itemId = item.Id,
            quantity = 5,
            unit = "kg",
            unitCost = 3.50m
        });
        var error = await TestApi.ErrorAsync(denied, HttpStatusCode.Forbidden);
        Assert.Equal("forbidden", error.Code);

        await TestData.ReceiveStockAsync(warehouse, item.Id, 5);
        var detail = await TestData.ItemAsync(owner, item.Id);
        Assert.Equal(5, detail.Balance);
    }

    [Fact]
    public async Task Movement_register_hides_prices_invoice_and_customer_data_from_warehouse()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");

        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(
            owner, item.Id, 10,
            supplierName: "Hidden Supplier", documentRef: "DOC-1", unitCost: 7.5m);
        var customer = await TestData.CreateCustomerAsync(owner);
        var invoice = await TestData.CreateInvoiceAsync(
            owner, "Cash", customer.Id, item.Id, "kg", 2, 20,
            paymentMethod: "Cash");

        var warehouseResponse = await TestApi.GetAsync(
            warehouse, $"/api/stock/movements?itemId={item.Id}");
        Assert.Equal(HttpStatusCode.OK, warehouseResponse.StatusCode);
        var warehouseJson = await warehouseResponse.Content.ReadAsStringAsync();
        Assert.DoesNotContain("\"unitCost\"", warehouseJson);
        Assert.DoesNotContain("\"invoiceId\"", warehouseJson);
        Assert.DoesNotContain("\"invoiceNumber\"", warehouseJson);
        Assert.DoesNotContain("\"customerName\"", warehouseJson);
        Assert.Contains("\"supplierName\"", warehouseJson);
        Assert.Contains("\"documentRef\"", warehouseJson);

        var ownerMovements = await TestData.StockMovementsAsync(
            owner, $"itemId={item.Id}");
        var sold = Assert.Single(ownerMovements.Movements, m => m.Type == "Sold");
        Assert.Equal(invoice.Id, sold.InvoiceId);
        Assert.Equal(invoice.Number, sold.InvoiceNumber);
        Assert.Equal(customer.Name, sold.CustomerName);
        Assert.Contains(ownerMovements.Movements,
            m => m.Type == "Received" && m.UnitCost == 7.5m);

        var accountantMovements = await TestData.StockMovementsAsync(
            accountant, $"itemId={item.Id}");
        Assert.Contains(accountantMovements.Movements,
            m => m.Type == "Sold" && m.InvoiceNumber == invoice.Number
                 && m.CustomerName == customer.Name);
        Assert.Contains(accountantMovements.Movements,
            m => m.Type == "Received" && m.UnitCost == 7.5m);

        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.GetAsync(sales, $"/api/stock/movements?itemId={item.Id}"))
                .StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.GetAsync(owner, $"/api/stock/movements?itemId={item.Id}"))
                .StatusCode);
    }

    [Fact]
    public async Task Movement_filters_and_daily_totals_cover_the_filtered_set()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 10);
        await TestData.ReceiveStockAsync(owner, item.Id, 5);
        await TestData.AdjustStockAsync(owner, item.Id, -2, "kg", "damage");
        var customer = await TestData.CreateCustomerAsync(owner);
        await TestData.CreateInvoiceAsync(
            owner, "Cash", customer.Id, item.Id, "kg", 3, 20,
            paymentMethod: "Cash");

        var received = await TestData.StockMovementsAsync(
            owner, $"itemId={item.Id}&type=Received");
        Assert.Equal(2, received.Movements.Count);
        var receivedTotal = Assert.Single(received.DailyTotals);
        Assert.Equal(15, receivedTotal.Received);
        Assert.Equal(0, receivedTotal.Sold);
        Assert.Equal(0, receivedTotal.Adjusted);

        var all = await TestData.StockMovementsAsync(owner, $"itemId={item.Id}");
        Assert.Equal(4, all.Movements.Count);
        var total = Assert.Single(all.DailyTotals);
        Assert.Equal(15, total.Received);
        Assert.Equal(3, total.Sold);
        Assert.Equal(-2, total.Adjusted);

        var sold = await TestData.StockMovementsAsync(
            owner, $"itemId={item.Id}&type=Sold");
        Assert.Single(sold.Movements);
        Assert.Equal(3, Assert.Single(sold.DailyTotals).Sold);

        var invalid = await TestApi.GetAsync(
            owner, $"/api/stock/movements?itemId={item.Id}&type=Nope");
        var error = await TestApi.ErrorAsync(invalid, HttpStatusCode.BadRequest);
        Assert.Equal("unknown_movement_type", error.Code);
    }
}
