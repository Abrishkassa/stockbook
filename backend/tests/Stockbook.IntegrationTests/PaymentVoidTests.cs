using System.Net;
using Npgsql;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class PaymentVoidTests
{
    private readonly IntegrationFixture _fixture;

    public PaymentVoidTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Voiding_a_partial_payment_reopens_fifo_balance_without_changing_past_collections()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 100);
        var customer = await TestData.CreateCustomerAsync(owner);

        var invoiceDate = TestData.Today.AddDays(-40);
        var invoice = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 20, 50,
            TestData.MiddayUtc(invoiceDate));

        var paymentDate = TestData.Today.AddDays(-10);
        var payment = await TestData.CreatePaymentAsync(
            owner, customer.Id, 400, "Cash", TestData.MiddayUtc(paymentDate),
            reference: $"partial-{Guid.NewGuid():N}");

        var receiptReportBefore = await TestData.ReportAsync(owner, paymentDate);
        var todayBefore = await TestData.ReportAsync(owner, TestData.Today);

        var before = await TestData.CustomerAsync(owner, customer.Id);
        Assert.Equal(600, before.BalanceOwed);
        Assert.Equal(600, before.Overdue);
        Assert.NotNull(before.LastPaymentAt);

        var ledgerBefore = await TestData.LedgerAsync(owner, customer.Id);
        Assert.Equal(600, ledgerBefore.Balance);
        Assert.Equal(600, ledgerBefore.Aging.Overdue);
        Assert.Equal(2, ledgerBefore.Entries.Count);

        var voidResponse = await TestApi.PostAsync(owner, $"/api/payments/{payment.Id}/void",
            new { reason = "Cheque bounced" });
        var voided = await TestApi.SuccessAsync<PaymentDto>(voidResponse);
        Assert.True(voided.Voided);
        Assert.Equal("Cheque bounced", voided.VoidReason);
        Assert.Equal(_fixture.UserId("owner@test.local"), voided.VoidedByUserId);
        Assert.Equal("Owner A", voided.CreatedByName);

        var doubleVoid = await TestApi.PostAsync(owner, $"/api/payments/{payment.Id}/void",
            new { reason = "again" });
        var doubleError = await TestApi.ErrorAsync(doubleVoid, HttpStatusCode.Conflict);
        Assert.Equal("already_voided", doubleError.Code);

        // The payment receipt day is a historical fact even though the payment was voided later.
        var receiptReportAfter = await TestData.ReportAsync(owner, paymentDate);
        Assert.Equal(receiptReportBefore.Collections, receiptReportAfter.Collections);
        Assert.Equal(receiptReportBefore.PaymentVoids, receiptReportAfter.PaymentVoids);
        Assert.Equal(receiptReportBefore.NetCollections, receiptReportAfter.NetCollections);
        Assert.Equal(receiptReportBefore.TotalOwed, receiptReportAfter.TotalOwed);

        var todayAfter = await TestData.ReportAsync(owner, TestData.Today);
        Assert.Equal(todayBefore.Collections, todayAfter.Collections);
        Assert.Equal(todayBefore.PaymentVoids + payment.Amount, todayAfter.PaymentVoids);
        Assert.Equal(todayAfter.Collections - todayAfter.PaymentVoids, todayAfter.NetCollections);

        var after = await TestData.CustomerAsync(owner, customer.Id);
        Assert.Equal(1000, after.BalanceOwed);
        Assert.Equal(1000, after.Overdue);
        Assert.Null(after.LastPaymentAt);

        var ledgerAfter = await TestData.LedgerAsync(owner, customer.Id);
        Assert.Equal(1000, ledgerAfter.Balance);
        Assert.Equal(1000, ledgerAfter.Aging.Overdue);
        Assert.Equal(2, ledgerAfter.Entries.Count);
        var voidedEntry = Assert.Single(ledgerAfter.Entries, e => e.Type == "Payment");
        Assert.True(voidedEntry.Voided);
        Assert.False(voidedEntry.AffectsBalance);
        Assert.Equal("Cheque bounced", voidedEntry.VoidReason);
        Assert.Equal(-400, voidedEntry.Amount);
        Assert.Equal(1000, voidedEntry.Balance);

        // The two frontend endpoints must agree for every customer, not just this one.
        foreach (var listed in await TestData.CustomersAsync(owner))
        {
            var ledger = await TestData.LedgerAsync(owner, listed.Id);
            Assert.Equal(listed.BalanceOwed, ledger.Balance);
            Assert.Equal(listed.Overdue, ledger.Aging.Overdue);
            Assert.Equal(listed.CustomerCredit, ledger.CustomerCredit);
        }
    }

    [Fact]
    public async Task An_overpayment_is_a_zero_balance_plus_separate_positive_credit()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var customer = await TestData.CreateCustomerAsync(owner);
        await TestData.CreatePaymentAsync(
            owner, customer.Id, 500, reference: $"credit-{Guid.NewGuid():N}");

        var listed = await TestData.CustomerAsync(owner, customer.Id);
        Assert.Equal(0, listed.BalanceOwed);
        Assert.Equal(500, listed.CustomerCredit);
        Assert.NotNull(listed.LastPaymentAt);

        var ledger = await TestData.LedgerAsync(owner, customer.Id);
        Assert.Equal(0, ledger.Balance);
        Assert.Equal(500, ledger.CustomerCredit);
        var entry = Assert.Single(ledger.Entries);
        Assert.Equal(-500, entry.Balance);
    }

    [Fact]
    public async Task Payment_retry_replays_and_a_different_body_conflicts()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var customer = await TestData.CreateCustomerAsync(owner);
        var reference = $"pay-{Guid.NewGuid():N}";
        var key = Guid.NewGuid().ToString();

        var body = new
        {
            customerId = customer.Id,
            amount = 125.50m,
            method = "Cash",
            date = (DateTime?)null,
            reference
        };

        var firstResponse = await TestApi.PostAsync(owner, "/api/payments", body, key);
        var first = await TestApi.SuccessAsync<PaymentDto>(firstResponse);

        var secondResponse = await TestApi.PostAsync(owner, "/api/payments", body, key);
        var second = await TestApi.SuccessAsync<PaymentDto>(secondResponse);
        Assert.Equal(first.Id, second.Id);
        Assert.Equal("Owner A", first.CreatedByName);
        Assert.Equal("Owner A", second.CreatedByName);

        var count = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "Payments" WHERE "Reference" = @reference""",
            new NpgsqlParameter("reference", reference));
        Assert.Equal(1, count);

        var conflict = await TestApi.PostAsync(owner, "/api/payments", new
        {
            customerId = customer.Id,
            amount = 126m,
            method = "Cash",
            date = (DateTime?)null,
            reference
        }, key);
        var error = await TestApi.ErrorAsync(conflict, HttpStatusCode.Conflict);
        Assert.Equal("idempotency_conflict", error.Code);

        count = await _fixture.ScalarAsync<long>(
            """SELECT count(*) FROM "Payments" WHERE "Reference" = @reference""",
            new NpgsqlParameter("reference", reference));
        Assert.Equal(1, count);
    }
}
