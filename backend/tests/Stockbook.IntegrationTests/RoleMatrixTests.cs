using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class RoleMatrixTests
{
    private readonly IntegrationFixture _fixture;

    public RoleMatrixTests(IntegrationFixture fixture) => _fixture = fixture;

    private sealed record Scenario(Guid ItemId, Guid CustomerId, Guid InvoiceId);

    private static async Task<Scenario> SetupAsync(HttpClient owner)
    {
        var item = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", reorderLevel: 0, sellingUnits: ("bag", 50));
        await TestData.ReceiveStockAsync(owner, item.Id, 10, "bag");
        var customer = await TestData.CreateCustomerAsync(owner, creditLimit: 10_000);
        var invoice = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "bag", 1, 500);
        return new Scenario(item.Id, customer.Id, invoice.Id);
    }

    private static void AssertStatus(HttpResponseMessage response, HttpStatusCode expected) =>
        Assert.Equal(expected, response.StatusCode);

    [Fact]
    public async Task Sales_can_sell_and_record_repayments_but_cannot_read_payments_report_or_void()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");
        var data = await SetupAsync(owner);

        AssertStatus(await TestApi.GetAsync(sales, "/api/items"), HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(sales,
            $"/api/stock/bincard/{data.ItemId}"), HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(sales, "/api/customers"), HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(sales, "/api/invoices"), HttpStatusCode.OK);

        var detail = await TestApi.SuccessAsync<InvoiceDetailDto>(
            await TestApi.GetAsync(sales, $"/api/invoices/{data.InvoiceId}"));
        Assert.All(detail.Lines, line => Assert.False(string.IsNullOrWhiteSpace(line.ItemName)));

        var createdResponse = await TestApi.PostAsync(sales, "/api/invoices",
            TestData.InvoiceBody("Credit", data.CustomerId, data.ItemId, "bag", 1, 500));
        AssertStatus(createdResponse, HttpStatusCode.Created);
        var created = await TestApi.SuccessAsync<InvoiceCreateDto>(createdResponse);
        Assert.Equal("Sales A", created.CreatedByName);

        var ownerPayment = await TestData.CreatePaymentAsync(
            owner, data.CustomerId, 10, reference: $"role-{Guid.NewGuid():N}");
        AssertStatus(await TestApi.GetAsync(owner, $"/api/payments/{ownerPayment.Id}"),
            HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(sales, $"/api/payments/{ownerPayment.Id}"),
            HttpStatusCode.Forbidden);

        var salesPayment = await TestApi.PostAsync(sales, "/api/payments", new
        {
            customerId = data.CustomerId,
            amount = 10,
            method = "Cash"
        });
        AssertStatus(salesPayment, HttpStatusCode.Created);
        var salesPaymentDto = await TestApi.SuccessAsync<PaymentDto>(salesPayment);
        Assert.Equal("Sales A", salesPaymentDto.CreatedByName);

        // Sales may create a repayment but does not get the payment list or receipt detail.
        AssertStatus(await TestApi.GetAsync(sales, "/api/payments"),
            HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(sales, $"/api/payments/{salesPaymentDto.Id}"),
            HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(sales, "/api/collections/current"),
            HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(sales, "/api/collections"),
            HttpStatusCode.OK);
        AssertStatus(await TestApi.PostAsync(sales, "/api/stock/adjust", new
        {
            itemId = data.ItemId,
            quantity = -1,
            unit = "kg",
            reason = "damage"
        }), HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(sales, "/api/reports/daily-summary"),
            HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(sales,
            $"/api/customers/{data.CustomerId}/ledger"), HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.PostAsync(sales, $"/api/invoices/{data.InvoiceId}/void",
            new { reason = "not allowed" }), HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(sales, "/api/users"), HttpStatusCode.Forbidden);

        // Approved deviation: Sales may correct a customer's name and phone...
        var nameUpdate = await TestApi.PatchAsync(sales, $"/api/customers/{data.CustomerId}",
            new { name = "Renamed by Sales", phone = "0911222333" });
        AssertStatus(nameUpdate, HttpStatusCode.OK);

        // ...but the credit limit stays Owner-only.
        var creditUpdate = await TestApi.PatchAsync(sales, $"/api/customers/{data.CustomerId}",
            new { creditLimit = 20_000 });
        var creditError = await TestApi.ErrorAsync(creditUpdate, HttpStatusCode.Forbidden);
        Assert.Equal("forbidden", creditError.Code);
    }

    [Fact]
    public async Task Warehouse_can_stock_items_but_cannot_touch_money_or_reports()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");

        var item = await TestData.CreateItemAsync(warehouse, baseUnit: "pcs");
        AssertStatus(await TestApi.PostAsync(warehouse, "/api/stock/receive", new
        {
            itemId = item.Id,
            quantity = 5,
            unit = "pcs",
            note = "warehouse receipt"
        }), HttpStatusCode.NoContent);

        var binCard = await TestApi.SuccessAsync<BinCardEntryDto[]>(
            await TestApi.GetAsync(warehouse, $"/api/stock/bincard/{item.Id}"));
        Assert.Single(binCard);
        Assert.Equal(5, binCard[0].RunningBalance);

        AssertStatus(await TestApi.GetAsync(warehouse, "/api/invoices"),
            HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(warehouse, "/api/customers"),
            HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(warehouse, "/api/reports/daily-summary"),
            HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.PostAsync(warehouse, "/api/payments", new
        {
            customerId = Guid.NewGuid(),
            amount = 1,
            method = "Cash"
        }), HttpStatusCode.Forbidden);

        // Owner remains allowed everywhere Warehouse is.
        AssertStatus(await TestApi.GetAsync(owner, $"/api/items/{item.Id}"),
            HttpStatusCode.OK);
    }

    [Fact]
    public async Task Accountant_reads_money_and_stock_but_cannot_change_stock_or_sell()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");
        var data = await SetupAsync(owner);

        AssertStatus(await TestApi.GetAsync(accountant, "/api/customers"),
            HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(accountant,
            $"/api/customers/{data.CustomerId}/ledger"), HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(accountant, "/api/invoices"),
            HttpStatusCode.OK);

        var detail = await TestApi.SuccessAsync<InvoiceDetailDto>(
            await TestApi.GetAsync(accountant, $"/api/invoices/{data.InvoiceId}"));
        Assert.All(detail.Lines, line => Assert.False(string.IsNullOrWhiteSpace(line.ItemName)));
        Assert.Equal("Owner A", detail.CreatedByName);

        var paymentResponse = await TestApi.PostAsync(accountant, "/api/payments", new
        {
            customerId = data.CustomerId,
            amount = 50,
            method = "Cash",
            reference = $"acc-{Guid.NewGuid():N}"
        });
        var payment = await TestApi.SuccessAsync<PaymentDto>(paymentResponse);
        Assert.Equal("Accountant A", payment.CreatedByName);
        AssertStatus(await TestApi.GetAsync(accountant, $"/api/payments/{payment.Id}"),
            HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(owner, $"/api/payments/{payment.Id}"),
            HttpStatusCode.OK);

        // The response exposes the creator's display name only, not their email or role.
        var paymentBody = await TestApi.BodyAsync(
            await TestApi.GetAsync(accountant, $"/api/payments/{payment.Id}"));
        Assert.Contains("\"createdByName\":\"Accountant A\"", paymentBody);
        Assert.DoesNotContain("@test.local", paymentBody);

        AssertStatus(await TestApi.GetAsync(accountant, "/api/reports/daily-summary"),
            HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(accountant, "/api/items"),
            HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(accountant, $"/api/items/{data.ItemId}"),
            HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(accountant,
            $"/api/stock/bincard/{data.ItemId}"), HttpStatusCode.OK);
        AssertStatus(await TestApi.PostAsync(accountant, "/api/invoices",
            TestData.InvoiceBody("Credit", data.CustomerId, data.ItemId, "bag", 1, 500)),
            HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.PostAsync(accountant, "/api/stock/adjust", new
        {
            itemId = data.ItemId,
            quantity = -1,
            unit = "kg",
            reason = "damage"
        }), HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.PostAsync(accountant,
            $"/api/invoices/{data.InvoiceId}/void", new { reason = "not allowed" }),
            HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Owner_can_void_and_manage_users_but_a_role_less_user_is_forbidden_everywhere()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var roleless = await _fixture.ClientForAsync("roleless@test.local");
        var data = await SetupAsync(owner);

        AssertStatus(await TestApi.GetAsync(owner, "/api/reports/daily-summary"),
            HttpStatusCode.OK);
        AssertStatus(await TestApi.GetAsync(owner, "/api/users"), HttpStatusCode.OK);

        var voided = await TestApi.PostAsync(owner, $"/api/invoices/{data.InvoiceId}/void",
            new { reason = "Owner correction" });
        AssertStatus(voided, HttpStatusCode.OK);

        AssertStatus(await TestApi.GetAsync(roleless, "/api/items"), HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(roleless, "/api/invoices"), HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(roleless, "/api/customers"), HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(roleless, "/api/reports/daily-summary"),
            HttpStatusCode.Forbidden);
        AssertStatus(await TestApi.GetAsync(roleless, "/api/users"), HttpStatusCode.Forbidden);
    }
}
