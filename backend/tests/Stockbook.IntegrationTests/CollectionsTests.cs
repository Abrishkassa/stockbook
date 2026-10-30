using System.Net;
using Stockbook.Api.Auth;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class CollectionsTests
{
    private readonly IntegrationFixture _fixture;

    public CollectionsTests(IntegrationFixture fixture) => _fixture = fixture;

    private static async Task<(ItemDto Item, CustomerBasicDto Customer, ReceivingAccountDto Account)>
        SetupAsync(HttpClient owner)
    {
        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 100);
        var customer = await TestData.CreateCustomerAsync(owner, creditLimit: 10_000);
        var account = await TestData.CreateAccountAsync(owner, type: "Bank");
        return (item, customer, account);
    }

    private async Task<(HttpClient Client, Guid UserId)> NewSalesAsync(HttpClient owner)
    {
        var created = await TestData.CreateUserAsync(owner, Roles.Sales);
        var client = await _fixture.ClientForAsync(created.Email, created.Password);
        return (client, created.User.Id);
    }

    [Fact]
    public async Task Current_expected_cash_excludes_bank_credit_and_voided_items()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var salesSession = await NewSalesAsync(owner);
        using var sales = salesSession.Client;
        var (item, customer, account) = await SetupAsync(owner);

        var cashInvoice = await TestData.CreateInvoiceAsync(
            sales, "Cash", customer.Id, item.Id, "kg", 1, 100,
            paymentMethod: "Cash");
        var bankInvoice = await TestData.CreateInvoiceAsync(
            sales, "Cash", customer.Id, item.Id, "kg", 1, 200,
            paymentMethod: "BankTransfer",
            receivingAccountId: account.Id,
            paymentReference: $"bank-{Guid.NewGuid():N}");
        await TestData.CreateInvoiceAsync(
            sales, "Credit", customer.Id, item.Id, "kg", 1, 300);
        await TestData.CreatePaymentAsync(sales, customer.Id, 50, "Cash");
        await TestData.CreatePaymentAsync(
            sales, customer.Id, 70, "BankTransfer",
            reference: $"repay-{Guid.NewGuid():N}",
            receivingAccountId: account.Id);
        var voidedCash = await TestData.CreateInvoiceAsync(
            sales, "Cash", customer.Id, item.Id, "kg", 1, 40,
            paymentMethod: "Cash");
        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.PostAsync(owner, $"/api/invoices/{voidedCash.Id}/void",
                new { reason = "test void" })).StatusCode);

        var current = await TestData.CurrentCollectionAsync(sales);
        Assert.Equal(150, current.ExpectedCash);
        Assert.Equal(5, current.ItemCount);
        Assert.Equal(150, current.Totals.Cash);
        Assert.DoesNotContain(current.Items, i => i.Id == voidedCash.Id);
        Assert.Contains(current.Items, i => i.Id == bankInvoice.Id
                                            && i.Method == "BankTransfer"
                                            && i.ReceivingAccountName == account.Name
                                            && i.Reference != null);
        Assert.Contains(current.Items, i => i.Id == cashInvoice.Id && i.Method == "Cash");
        Assert.Contains(current.Items, i => i.Method == "Credit");
        Assert.Single(current.Totals.Bank);
        Assert.Equal(270, current.Totals.Bank[0].Amount);
        Assert.Empty(current.Totals.Mobile);
    }

    [Fact]
    public async Task Submission_stamps_every_method_and_difference_is_declared_minus_expected()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");
        var salesSession = await NewSalesAsync(owner);
        using var sales = salesSession.Client;
        var salesId = salesSession.UserId;
        var (item, customer, account) = await SetupAsync(owner);

        var cashInvoice = await TestData.CreateInvoiceAsync(
            sales, "Cash", customer.Id, item.Id, "kg", 1, 100,
            paymentMethod: "Cash");
        await TestData.CreateInvoiceAsync(
            sales, "Cash", customer.Id, item.Id, "kg", 1, 200,
            paymentMethod: "MobileMoney",
            receivingAccountId: account.Id,
            paymentReference: $"mobile-{Guid.NewGuid():N}");
        await TestData.CreateInvoiceAsync(
            sales, "Credit", customer.Id, item.Id, "kg", 1, 300);
        await TestData.CreatePaymentAsync(sales, customer.Id, 50, "Cash");

        var submitted = await TestData.SubmitCollectionAsync(sales, 140, "short by ten");
        Assert.Equal(150, submitted.ExpectedCash);
        Assert.Equal(140, submitted.DeclaredCash);
        Assert.Equal(-10, submitted.Difference);
        Assert.Equal("Submitted", submitted.Status);
        Assert.Equal(4, submitted.Lines.Count);
        Assert.Empty((await TestData.CurrentCollectionAsync(sales)).Items);

        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PostAsync(sales,
                $"/api/collections/{submitted.Id}/confirm", new { })).StatusCode);

        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.PostAsync(owner, $"/api/invoices/{cashInvoice.Id}/void",
                new { reason = "changed after hand-over" })).StatusCode);

        var listed = await TestData.CollectionsAsync(owner, $"userId={salesId}");
        var row = Assert.Single(listed);
        Assert.Equal(100, row.VoidedAfterSubmission);
        Assert.True(row.ChangedAfterSubmission);
        Assert.Equal(-10, row.Difference);

        var confirmed = await TestApi.PostAsync(accountant,
            $"/api/collections/{submitted.Id}/confirm", new { });
        var confirmedDto = await TestApi.SuccessAsync<CollectionConfirmDto>(confirmed);
        Assert.Equal("Confirmed", confirmedDto.Status);
        Assert.Equal("Accountant A", confirmedDto.ConfirmedByName);

        var salesHistory = await TestData.CollectionsAsync(sales);
        Assert.Equal("Confirmed", Assert.Single(salesHistory).Status);
        Assert.Equal("Accountant A", salesHistory[0].ConfirmedByName);
    }

    [Fact]
    public async Task Second_submission_contains_only_newer_items()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var salesSession = await NewSalesAsync(owner);
        using var sales = salesSession.Client;
        var salesId = salesSession.UserId;
        var (item, customer, _) = await SetupAsync(owner);

        await TestData.CreateInvoiceAsync(
            sales, "Cash", customer.Id, item.Id, "kg", 1, 100,
            paymentMethod: "Cash");
        var first = await TestData.SubmitCollectionAsync(sales, 100);
        Assert.Single(first.Lines);
        Assert.Equal(0, first.Difference);

        await TestData.CreateInvoiceAsync(
            sales, "Cash", customer.Id, item.Id, "kg", 1, 50,
            paymentMethod: "Cash");
        await TestData.CreatePaymentAsync(sales, customer.Id, 20, "Cash");

        var current = await TestData.CurrentCollectionAsync(sales);
        Assert.Equal(70, current.ExpectedCash);
        Assert.Equal(2, current.ItemCount);

        var second = await TestData.SubmitCollectionAsync(sales, 75);
        Assert.Equal(70, second.ExpectedCash);
        Assert.Equal(5, second.Difference);
        Assert.Equal(2, second.Lines.Count);
        Assert.DoesNotContain(second.Lines, l => l.Id == first.Lines[0].Id);

        var history = await TestData.CollectionsAsync(owner, $"userId={salesId}");
        Assert.Equal(2, history.Length);
        Assert.Equal(second.Id, history[0].Id);
        Assert.Equal(first.Id, history[1].Id);
        Assert.Single(history[1].Lines);
    }

    [Fact]
    public async Task Empty_submission_is_rejected_and_an_idempotent_replay_does_not_duplicate()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var salesSession = await NewSalesAsync(owner);
        using var sales = salesSession.Client;
        var (item, customer, _) = await SetupAsync(owner);

        var empty = await TestApi.PostAsync(sales, "/api/collections/submit",
            new { declaredCash = 0 });
        var emptyError = await TestApi.ErrorAsync(empty, HttpStatusCode.BadRequest);
        Assert.Equal("empty_submission", emptyError.Code);

        await TestData.CreateInvoiceAsync(
            sales, "Cash", customer.Id, item.Id, "kg", 1, 30,
            paymentMethod: "Cash");

        var key = $"collection-{Guid.NewGuid():N}";
        var first = await TestData.SubmitCollectionAsync(sales, 30, idempotencyKey: key);
        var replay = await TestData.SubmitCollectionAsync(sales, 30, idempotencyKey: key);
        Assert.Equal(first.Id, replay.Id);
        Assert.Equal(first.ExpectedCash, replay.ExpectedCash);

        Assert.Single(await TestData.CollectionsAsync(sales));
    }

    [Fact]
    public async Task Sales_cannot_see_another_salespersons_collection_and_other_tenant_sees_none()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var ownerB = await _fixture.ClientForAsync("owner-b@test.local");
        var sessionA = await NewSalesAsync(owner);
        using var salesA = sessionA.Client;
        var salesAId = sessionA.UserId;
        var sessionB = await NewSalesAsync(owner);
        using var salesB = sessionB.Client;
        var salesBId = sessionB.UserId;
        var (item, customer, _) = await SetupAsync(owner);

        await TestData.CreateInvoiceAsync(
            salesA, "Cash", customer.Id, item.Id, "kg", 1, 90,
            paymentMethod: "Cash");
        var submitted = await TestData.SubmitCollectionAsync(salesA, 90);

        Assert.Empty((await TestData.CurrentCollectionAsync(salesB)).Items);
        Assert.Empty(await TestData.CollectionsAsync(salesB));
        Assert.Empty(await TestData.CollectionsAsync(salesB, $"userId={salesAId}"));

        var ownerRows = await TestData.CollectionsAsync(owner, $"userId={salesAId}");
        Assert.Equal(submitted.Id, Assert.Single(ownerRows).Id);
        Assert.Empty(await TestData.CollectionsAsync(ownerB, $"userId={salesAId}"));

        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PostAsync(salesB,
                $"/api/collections/{submitted.Id}/confirm", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.PostAsync(owner,
                $"/api/collections/{submitted.Id}/confirm", new { })).StatusCode);

        Assert.Empty((await TestData.CurrentCollectionAsync(salesB)).Items);
        Assert.Equal(0, (await TestData.CurrentCollectionAsync(salesB)).ExpectedCash);
        Assert.Empty(await TestData.CollectionsAsync(salesB, $"userId={salesBId}"));
    }

    [Fact]
    public async Task Payment_void_after_submission_is_owner_only()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");
        var salesSession = await NewSalesAsync(owner);
        using var sales = salesSession.Client;
        var customer = await TestData.CreateCustomerAsync(owner);
        var payment = await TestData.CreatePaymentAsync(sales, customer.Id, 25, "Cash");

        await TestData.SubmitCollectionAsync(sales, 25);

        var denied = await TestApi.PostAsync(accountant, $"/api/payments/{payment.Id}/void",
            new { reason = "accountant cannot after submit" });
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);

        var allowed = await TestApi.PostAsync(owner, $"/api/payments/{payment.Id}/void",
            new { reason = "owner correction" });
        Assert.Equal(HttpStatusCode.OK, allowed.StatusCode);
    }
}
