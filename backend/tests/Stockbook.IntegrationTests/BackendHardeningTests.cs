using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class BackendHardeningTests
{
    private readonly IntegrationFixture _fixture;

    public BackendHardeningTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Creating_a_customer_with_a_credit_limit_requires_an_owner()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");

        var denied = await TestApi.PostAsync(sales, "/api/customers", new
        {
            name = $"Sales credit {Guid.NewGuid():N}",
            phone = "0911000000",
            creditLimit = 5_000m
        });
        var error = await TestApi.ErrorAsync(denied, HttpStatusCode.Forbidden);
        Assert.Equal("forbidden", error.Code);

        var withoutLimit = await TestApi.PostAsync(sales, "/api/customers", new
        {
            name = $"Sales no-limit {Guid.NewGuid():N}",
            phone = "0911000000",
            creditLimit = (decimal?)null
        });
        var salesCustomer = await TestApi.SuccessAsync<CustomerBasicDto>(withoutLimit);
        Assert.Null(salesCustomer.CreditLimit);

        var ownerCreated = await TestApi.PostAsync(owner, "/api/customers", new
        {
            name = $"Owner limit {Guid.NewGuid():N}",
            phone = "0911000000",
            creditLimit = 7_500m
        });
        var ownerCustomer = await TestApi.SuccessAsync<CustomerBasicDto>(ownerCreated);
        Assert.Equal(7_500m, ownerCustomer.CreditLimit);
    }

    [Fact]
    public async Task Payment_list_filters_by_customer_and_day_and_keeps_voided_rows()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var customer = await TestData.CreateCustomerAsync(owner);
        var otherCustomer = await TestData.CreateCustomerAsync(owner);

        var olderDate = TestData.Today.AddDays(-30);
        var newerDate = TestData.Today.AddDays(-10);
        var bank = await TestData.CreateAccountAsync(owner, type: "Bank");
        var older = await TestData.CreatePaymentAsync(
            owner, customer.Id, 100, "Cash", TestData.MiddayUtc(olderDate),
            reference: $"older-{Guid.NewGuid():N}");
        var newer = await TestData.CreatePaymentAsync(
            owner, customer.Id, 250, "BankTransfer", TestData.MiddayUtc(newerDate),
            reference: $"newer-{Guid.NewGuid():N}", receivingAccountId: bank.Id);
        await TestData.CreatePaymentAsync(
            owner, otherCustomer.Id, 900, "Cash", TestData.MiddayUtc(newerDate),
            reference: $"other-{Guid.NewGuid():N}");

        var voided = await TestApi.PostAsync(owner, $"/api/payments/{older.Id}/void",
            new { reason = "Receipt was cancelled" });
        Assert.Equal(HttpStatusCode.OK, voided.StatusCode);

        var listed = await TestData.PaymentsAsync(owner, $"customerId={customer.Id}");
        Assert.Equal(2, listed.Length);
        Assert.Equal(newer.Id, listed[0].Id);
        Assert.Equal(older.Id, listed[1].Id);
        Assert.Equal(customer.Name, listed[0].CustomerName);
        Assert.Equal(250m, listed[0].Amount);
        Assert.Equal("BankTransfer", listed[0].Method);
        Assert.Equal("Owner A", listed[0].CreatedByName);
        Assert.False(listed[0].Voided);

        Assert.True(listed[1].Voided);
        Assert.Equal("Receipt was cancelled", listed[1].VoidReason);
        Assert.Equal(100m, listed[1].Amount);

        var ranged = await TestData.PaymentsAsync(
            owner,
            $"customerId={customer.Id}&from={olderDate:yyyy-MM-dd}&to={olderDate:yyyy-MM-dd}");
        Assert.Equal(older.Id, Assert.Single(ranged).Id);

        var limited = await TestData.PaymentsAsync(owner, $"customerId={customer.Id}&limit=1");
        Assert.Equal(newer.Id, Assert.Single(limited).Id);

        var reversed = await TestApi.GetAsync(owner,
            $"/api/payments?from={newerDate:yyyy-MM-dd}&to={olderDate:yyyy-MM-dd}");
        var rangeError = await TestApi.ErrorAsync(reversed, HttpStatusCode.BadRequest);
        Assert.Equal("from", rangeError.Field);

        var zeroLimit = await TestApi.GetAsync(owner, "/api/payments?limit=0");
        var limitError = await TestApi.ErrorAsync(zeroLimit, HttpStatusCode.BadRequest);
        Assert.Equal("limit", limitError.Field);
    }

    [Fact]
    public async Task Only_an_owner_can_backdate_an_invoice_or_a_payment()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");

        var item = await TestData.CreateItemAsync(owner, baseUnit: "kg");
        await TestData.ReceiveStockAsync(owner, item.Id, 100);
        var customer = await TestData.CreateCustomerAsync(owner, creditLimit: 50_000);
        var pastDate = TestData.Today.AddDays(-200);
        var pastMidday = TestData.MiddayUtc(pastDate);

        var reportBefore = await TestData.ReportAsync(owner, pastDate);

        var salesInvoice = await TestData.CreateInvoiceAsync(
            sales, "Credit", customer.Id, item.Id, "kg", 1, 10, pastMidday);
        var salesDetail = await TestData.InvoiceAsync(sales, salesInvoice.Id);
        Assert.True(salesDetail.IssuedAt > DateTime.UtcNow.AddMinutes(-2));
        Assert.True(salesDetail.IssuedAt < DateTime.UtcNow.AddMinutes(2));

        var salesReport = await TestData.ReportAsync(owner, pastDate);
        Assert.Equal(reportBefore.TotalSales, salesReport.TotalSales);

        var ownerInvoice = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 1, 20, pastMidday);
        Assert.Equal(pastMidday, (await TestData.InvoiceAsync(owner, ownerInvoice.Id)).IssuedAt);

        var collectionsBefore = (await TestData.ReportAsync(owner, pastDate)).Collections;
        var accountantPayment = await TestData.CreatePaymentAsync(
            accountant, customer.Id, 30, "Cash", pastMidday,
            reference: $"acc-backdate-{Guid.NewGuid():N}");
        var accountantDetail = await TestData.PaymentAsync(accountant, accountantPayment.Id);
        Assert.True(accountantDetail.ReceivedAt > DateTime.UtcNow.AddMinutes(-2));
        Assert.True(accountantDetail.ReceivedAt < DateTime.UtcNow.AddMinutes(2));

        var accountantReport = await TestData.ReportAsync(owner, pastDate);
        Assert.Equal(collectionsBefore, accountantReport.Collections);

        var ownerPayment = await TestData.CreatePaymentAsync(
            owner, customer.Id, 40, "Cash", pastMidday,
            reference: $"owner-backdate-{Guid.NewGuid():N}");
        Assert.Equal(pastMidday,
            (await TestData.PaymentAsync(owner, ownerPayment.Id)).ReceivedAt);

        var ownerReport = await TestData.ReportAsync(owner, pastDate);
        Assert.Equal(collectionsBefore + 40, ownerReport.Collections);
    }
}
