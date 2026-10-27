using System.Net;
using Npgsql;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class InvoiceVoidTests
{
    private readonly IntegrationFixture _fixture;

    public InvoiceVoidTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Void_restores_stock_hides_the_invoice_and_leaves_past_reports_alone()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(
            owner, baseUnit: "kg", sellingUnits: ("bag", 50));
        await TestData.ReceiveStockAsync(owner, item.Id, 10, "bag");
        var customer = await TestData.CreateCustomerAsync(owner);

        var issueDate = TestData.Today.AddDays(-5);
        var invoice = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "bag", 2, 700,
            TestData.MiddayUtc(issueDate));

        var pastBefore = await TestData.ReportAsync(owner, issueDate);
        var todayBefore = await TestData.ReportAsync(owner, TestData.Today);
        Assert.Equal(400, (await TestData.ItemAsync(owner, item.Id)).Balance);

        var voidResponse = await TestApi.PostAsync(owner,
            $"/api/invoices/{invoice.Id}/void",
            new { reason = "Customer returned the cement" });
        var voided = await TestApi.SuccessAsync<VoidedInvoiceDto>(voidResponse);

        Assert.Equal(HttpStatusCode.OK, voidResponse.StatusCode);
        Assert.True(voided.Voided);
        Assert.Equal("Customer returned the cement", voided.VoidReason);
        Assert.Equal(_fixture.UserId("owner@test.local"), voided.VoidedByUserId);
        Assert.Equal("Owner A", voided.VoidedByName);
        Assert.Equal(_fixture.UserId("owner@test.local"), voided.CreatedByUserId);
        Assert.Equal("Owner A", voided.CreatedByName);

        var detail = await TestData.InvoiceAsync(owner, invoice.Id);
        Assert.True(detail.Voided);
        Assert.NotEqual(default, detail.VoidedAt);
        Assert.Equal("Owner A", detail.VoidedByName);
        Assert.Equal("Owner A", detail.CreatedByName);
        Assert.Single(detail.Lines);

        var listed = await TestData.InvoicesAsync(owner, $"customerId={customer.Id}");
        Assert.True(Assert.Single(listed).Voided);
        Assert.Equal("Owner A", listed[0].CreatedByName);

        Assert.Equal(500, (await TestData.ItemAsync(owner, item.Id)).Balance);

        var reversals = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "StockMovements" WHERE "InvoiceId" = @id AND "Type" = 4""",
            new NpgsqlParameter("id", invoice.Id));
        Assert.Equal(1, reversals);

        var doubleVoid = await TestApi.PostAsync(owner, $"/api/invoices/{invoice.Id}/void",
            new { reason = "again" });
        var doubleError = await TestApi.ErrorAsync(doubleVoid, HttpStatusCode.Conflict);
        Assert.Equal("already_voided", doubleError.Code);

        // The historical report for the issue day is unchanged. The void belongs to today.
        var pastAfter = await TestData.ReportAsync(owner, issueDate);
        Assert.Equal(pastBefore.TotalSales, pastAfter.TotalSales);
        Assert.Equal(pastBefore.TotalOwed, pastAfter.TotalOwed);
        Assert.Equal(pastBefore.Voids, pastAfter.Voids);

        var todayAfter = await TestData.ReportAsync(owner, TestData.Today);
        Assert.Equal(todayBefore.TotalSales, todayAfter.TotalSales);
        Assert.Equal(todayBefore.PaymentVoids, todayAfter.PaymentVoids);
        Assert.Equal(todayBefore.Voids + invoice.Total, todayAfter.Voids);
        Assert.Equal(todayAfter.TotalSales - todayAfter.Voids, todayAfter.NetSales);

        // A VoidReversal is not an "adjustment to review".
        Assert.Equal(todayBefore.Adjustments.Count, todayAfter.Adjustments.Count);

        // Present-state customer balances exclude the voided invoice.
        var customerAfter = await TestData.CustomerAsync(owner, customer.Id);
        Assert.Equal(0, customerAfter.BalanceOwed);
        Assert.Equal(0, customerAfter.Overdue);

        var ledger = await TestData.LedgerAsync(owner, customer.Id);
        Assert.Equal(0, ledger.Balance);
        Assert.Equal(0, ledger.Aging.Total);

        // The voided invoice stays on the statement for audit, with its reason, but does
        // not move the balance or aging buckets.
        var voidedEntry = Assert.Single(ledger.Entries);
        Assert.True(voidedEntry.Voided);
        Assert.False(voidedEntry.AffectsBalance);
        Assert.Equal("Customer returned the cement", voidedEntry.VoidReason);
        Assert.Equal(0, voidedEntry.Balance);
    }

    [Fact]
    public async Task Concurrent_void_requests_reverse_stock_only_once()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 10);
        var customer = await TestData.CreateCustomerAsync(owner);
        var invoice = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 2, 50);

        var responses = await Task.WhenAll(
            TestApi.PostAsync(owner, $"/api/invoices/{invoice.Id}/void",
                new { reason = "Concurrent void A" }),
            TestApi.PostAsync(owner, $"/api/invoices/{invoice.Id}/void",
                new { reason = "Concurrent void B" }));

        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
        var loser = Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
        var error = await TestApi.ErrorAsync(loser, HttpStatusCode.Conflict);
        Assert.Equal("already_voided", error.Code);

        var reversals = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "StockMovements" WHERE "InvoiceId" = @id AND "Type" = 4""",
            new NpgsqlParameter("id", invoice.Id));
        Assert.Equal(1, reversals);
        Assert.Equal(10, (await TestData.ItemAsync(owner, item.Id)).Balance);
    }
}
