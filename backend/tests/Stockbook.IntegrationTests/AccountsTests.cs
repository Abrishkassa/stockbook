using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class AccountsTests
{
    private readonly IntegrationFixture _fixture;

    public AccountsTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Accounts_are_visible_to_owner_sales_and_accountant_but_not_warehouse()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");

        var account = await TestData.CreateAccountAsync(owner);

        Assert.Contains(await TestData.AccountsAsync(owner), a => a.Id == account.Id);
        Assert.Contains(await TestData.AccountsAsync(sales), a => a.Id == account.Id);
        Assert.Contains(await TestData.AccountsAsync(accountant), a => a.Id == account.Id);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.GetAsync(warehouse, "/api/accounts")).StatusCode);
    }

    [Fact]
    public async Task Only_owner_can_create_edit_and_deactivate_accounts()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");

        var newAccount = new
        {
            name = $"Mobile {Guid.NewGuid():N}",
            accountNumber = "0911000000",
            holderName = "Test Holder",
            type = "MobileMoney"
        };
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PostAsync(sales, "/api/accounts", newAccount)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PostAsync(accountant, "/api/accounts", newAccount)).StatusCode);

        var account = await TestData.CreateAccountAsync(owner);
        var edit = new { name = "Edited bank", accountNumber = "999", holderName = "New Holder" };
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PatchAsync(sales, $"/api/accounts/{account.Id}", edit)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PatchAsync(accountant, $"/api/accounts/{account.Id}", edit)).StatusCode);

        var editedResponse = await TestApi.PatchAsync(owner, $"/api/accounts/{account.Id}", edit);
        var edited = await TestApi.SuccessAsync<ReceivingAccountDto>(editedResponse);
        Assert.Equal("Edited bank", edited.Name);
        Assert.Equal("999", edited.AccountNumber);
        Assert.Equal("New Holder", edited.HolderName);

        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PostAsync(sales, $"/api/accounts/{account.Id}/deactivate", new { }))
                .StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.PostAsync(accountant, $"/api/accounts/{account.Id}/deactivate", new { }))
                .StatusCode);

        var deactivated = await TestApi.PostAsync(
            owner, $"/api/accounts/{account.Id}/deactivate", new { });
        Assert.Equal(HttpStatusCode.NoContent, deactivated.StatusCode);

        var listed = await TestData.AccountsAsync(owner);
        Assert.False(Assert.Single(listed, a => a.Id == account.Id).IsActive);
    }

    [Fact]
    public async Task Inactive_accounts_cannot_be_used_but_old_payments_keep_the_account_name()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var customer = await TestData.CreateCustomerAsync(owner);
        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 20);
        var account = await TestData.CreateAccountAsync(owner);

        var payment = await TestData.CreatePaymentAsync(
            owner, customer.Id, 75, "BankTransfer",
            reference: $"before-close-{Guid.NewGuid():N}",
            receivingAccountId: account.Id);
        Assert.Equal(account.Name, payment.ReceivingAccountName);

        await TestApi.PostAsync(owner, $"/api/accounts/{account.Id}/deactivate", new { });

        var invoiceResponse = await TestApi.PostAsync(owner, "/api/invoices",
            TestData.InvoiceBody(
                "Cash", customer.Id, item.Id, "kg", 1, 10,
                paymentMethod: "BankTransfer",
                receivingAccountId: account.Id,
                paymentReference: "inactive"));
        var error = await TestApi.ErrorAsync(invoiceResponse, HttpStatusCode.BadRequest);
        Assert.Equal("receiving_account_inactive", error.Code);

        var detail = await TestData.PaymentAsync(owner, payment.Id);
        Assert.Equal(account.Name, detail.ReceivingAccountName);
    }

    [Fact]
    public async Task Another_tenants_account_is_invisible_and_unusable()
    {
        using var ownerA = await _fixture.ClientForAsync("owner@test.local");
        using var ownerB = await _fixture.ClientForAsync("owner-b@test.local");

        var accountA = await TestData.CreateAccountAsync(ownerA);
        Assert.DoesNotContain(await TestData.AccountsAsync(ownerB), a => a.Id == accountA.Id);

        var itemB = await TestData.CreateItemAsync(ownerB);
        var customerB = await TestData.CreateCustomerAsync(ownerB);
        var response = await TestApi.PostAsync(ownerB, "/api/invoices",
            TestData.InvoiceBody(
                "Cash", customerB.Id, itemB.Id, "kg", 1, 10,
                paymentMethod: "BankTransfer",
                receivingAccountId: accountA.Id,
                paymentReference: "cross-tenant"));
        var error = await TestApi.ErrorAsync(response, HttpStatusCode.BadRequest);
        Assert.Equal("receiving_account_not_found", error.Code);
    }
}
