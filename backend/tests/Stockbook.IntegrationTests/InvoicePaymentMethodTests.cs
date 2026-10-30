using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class InvoicePaymentMethodTests
{
    private readonly IntegrationFixture _fixture;

    public InvoicePaymentMethodTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Cash_invoice_can_carry_an_optional_customer_and_defaults_to_cash_method()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 10);
        var customer = await TestData.CreateCustomerAsync(owner);

        var created = await TestData.CreateInvoiceAsync(
            owner, "Cash", customer.Id, item.Id, "kg", 2, 25);
        Assert.Equal("Cash", created.PaymentMethod);
        Assert.Null(created.ReceivingAccountId);

        var detail = await TestData.InvoiceAsync(owner, created.Id);
        Assert.Equal(customer.Id, detail.CustomerId);
        Assert.Equal("Cash", detail.PaymentMethod);
        Assert.Null(detail.ReceivingAccountId);
    }

    [Fact]
    public async Task Bank_and_mobile_invoices_require_an_active_account_and_reference()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 100);
        var customer = await TestData.CreateCustomerAsync(owner);
        var bank = await TestData.CreateAccountAsync(owner, type: "Bank");
        var mobile = await TestData.CreateAccountAsync(owner, type: "MobileMoney");

        var bankInvoice = await TestData.CreateInvoiceAsync(
            owner, "Cash", customer.Id, item.Id, "kg", 1, 100,
            paymentMethod: "BankTransfer",
            receivingAccountId: bank.Id,
            paymentReference: $"bank-{Guid.NewGuid():N}");
        Assert.Equal("BankTransfer", bankInvoice.PaymentMethod);
        Assert.Equal(bank.Id, bankInvoice.ReceivingAccountId);
        Assert.Equal(bank.Name, bankInvoice.ReceivingAccountName);

        var bankDetail = await TestData.InvoiceAsync(owner, bankInvoice.Id);
        Assert.Equal("BankTransfer", bankDetail.PaymentMethod);
        Assert.Equal(bank.Name, bankDetail.ReceivingAccountName);
        Assert.NotNull(bankDetail.PaymentReference);

        var mobileInvoice = await TestData.CreateInvoiceAsync(
            owner, "Cash", customer.Id, item.Id, "kg", 1, 100,
            paymentMethod: "MobileMoney",
            receivingAccountId: mobile.Id,
            paymentReference: $"mobile-{Guid.NewGuid():N}");
        Assert.Equal("MobileMoney", mobileInvoice.PaymentMethod);

        var noAccount = await TestApi.PostAsync(owner, "/api/invoices",
            TestData.InvoiceBody(
                "Cash", customer.Id, item.Id, "kg", 1, 100,
                paymentMethod: "BankTransfer",
                paymentReference: "missing-account"));
        var noAccountError = await TestApi.ErrorAsync(noAccount, HttpStatusCode.BadRequest);
        Assert.Equal("receiving_account_required", noAccountError.Code);
        Assert.Equal("receivingAccountId", noAccountError.Field);

        var noReference = await TestApi.PostAsync(owner, "/api/invoices",
            TestData.InvoiceBody(
                "Cash", customer.Id, item.Id, "kg", 1, 100,
                paymentMethod: "BankTransfer",
                receivingAccountId: bank.Id));
        var noReferenceError = await TestApi.ErrorAsync(noReference, HttpStatusCode.BadRequest);
        Assert.Equal("paymentReference", noReferenceError.Field);

        var cashWithAccount = await TestApi.PostAsync(owner, "/api/invoices",
            TestData.InvoiceBody(
                "Cash", customer.Id, item.Id, "kg", 1, 100,
                paymentMethod: "Cash",
                receivingAccountId: bank.Id));
        var cashError = await TestApi.ErrorAsync(cashWithAccount, HttpStatusCode.BadRequest);
        Assert.Equal("receivingAccountId", cashError.Field);

        var creditWithMethod = await TestApi.PostAsync(owner, "/api/invoices",
            TestData.InvoiceBody(
                "Credit", customer.Id, item.Id, "kg", 1, 100,
                paymentMethod: "Cash"));
        var creditError = await TestApi.ErrorAsync(creditWithMethod, HttpStatusCode.BadRequest);
        Assert.Equal("paymentMethod", creditError.Field);

        var cheque = await TestApi.PostAsync(owner, "/api/invoices",
            TestData.InvoiceBody(
                "Cash", customer.Id, item.Id, "kg", 1, 100,
                paymentMethod: "Cheque"));
        var chequeError = await TestApi.ErrorAsync(cheque, HttpStatusCode.BadRequest);
        Assert.Equal("unknown_payment_method", chequeError.Code);
    }

    [Fact]
    public async Task Payments_follow_the_same_account_rules_and_return_the_account_name()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var customer = await TestData.CreateCustomerAsync(owner);
        var bank = await TestData.CreateAccountAsync(owner, type: "Bank");

        var noAccount = await TestApi.PostAsync(owner, "/api/payments", new
        {
            customerId = customer.Id,
            amount = 25,
            method = "BankTransfer",
            reference = "missing-account"
        });
        var noAccountError = await TestApi.ErrorAsync(noAccount, HttpStatusCode.BadRequest);
        Assert.Equal("receiving_account_required", noAccountError.Code);

        var cashWithAccount = await TestApi.PostAsync(owner, "/api/payments", new
        {
            customerId = customer.Id,
            amount = 25,
            method = "Cash",
            receivingAccountId = bank.Id
        });
        var cashError = await TestApi.ErrorAsync(cashWithAccount, HttpStatusCode.BadRequest);
        Assert.Equal("receivingAccountId", cashError.Field);

        var noReference = await TestApi.PostAsync(owner, "/api/payments", new
        {
            customerId = customer.Id,
            amount = 25,
            method = "MobileMoney",
            receivingAccountId = bank.Id
        });
        var noReferenceError = await TestApi.ErrorAsync(noReference, HttpStatusCode.BadRequest);
        Assert.Equal("reference", noReferenceError.Field);

        var created = await TestData.CreatePaymentAsync(
            owner, customer.Id, 25, "BankTransfer",
            reference: $"bank-{Guid.NewGuid():N}",
            receivingAccountId: bank.Id);
        Assert.Equal(bank.Id, created.ReceivingAccountId);
        Assert.Equal(bank.Name, created.ReceivingAccountName);
        var detail = await TestData.PaymentAsync(owner, created.Id);
        Assert.Equal(bank.Name, detail.ReceivingAccountName);
    }

    [Fact]
    public async Task Sales_can_read_one_customer_balance_but_not_the_ledger()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");
        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 10);
        var customer = await TestData.CreateCustomerAsync(owner, creditLimit: 10_000);
        await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 3, 40);

        var detail = await TestData.CustomerDetailAsync(sales, customer.Id);
        Assert.Equal(120, detail.BalanceOwed);
        Assert.Equal(customer.Phone, detail.Phone);

        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.GetAsync(sales, $"/api/customers/{customer.Id}/ledger")).StatusCode);
    }
}
