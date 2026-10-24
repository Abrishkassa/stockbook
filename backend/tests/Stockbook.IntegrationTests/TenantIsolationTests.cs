using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class TenantIsolationTests
{
    private readonly IntegrationFixture _fixture;

    public TenantIsolationTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Another_tenants_rows_are_invisible_and_unusable()
    {
        using var ownerA = await _fixture.ClientForAsync("owner@test.local");
        using var ownerB = await _fixture.ClientForAsync("owner-b@test.local");

        var itemA = await TestData.CreateItemAsync(ownerA, baseUnit: "kg");
        await TestData.ReceiveStockAsync(ownerA, itemA.Id, 100);
        var customerA = await TestData.CreateCustomerAsync(ownerA);
        var invoiceA = await TestData.CreateInvoiceAsync(
            ownerA, "Credit", customerA.Id, itemA.Id, "kg", 10, 5);

        var inaccessibleItem = await TestApi.GetAsync(ownerB, $"/api/items/{itemA.Id}");
        var itemError = await TestApi.ErrorAsync(inaccessibleItem, HttpStatusCode.NotFound);
        Assert.Equal("item_not_found", itemError.Code);

        var inaccessibleCustomer = await TestApi.GetAsync(ownerB,
            $"/api/customers/{customerA.Id}");
        var customerError = await TestApi.ErrorAsync(
            inaccessibleCustomer, HttpStatusCode.NotFound);
        Assert.Equal("customer_not_found", customerError.Code);

        var inaccessibleInvoice = await TestApi.GetAsync(ownerB,
            $"/api/invoices/{invoiceA.Id}");
        var invoiceError = await TestApi.ErrorAsync(
            inaccessibleInvoice, HttpStatusCode.NotFound);
        Assert.Equal("invoice_not_found", invoiceError.Code);

        var inaccessibleBinCard = await TestApi.GetAsync(ownerB,
            $"/api/stock/bincard/{itemA.Id}");
        var binCardError = await TestApi.ErrorAsync(
            inaccessibleBinCard, HttpStatusCode.NotFound);
        Assert.Equal("item_not_found", binCardError.Code);

        var crossTenantInvoice = await TestApi.PostAsync(ownerB, "/api/invoices",
            TestData.InvoiceBody("Credit", customerA.Id, itemA.Id, "kg", 1, 5));
        var invoiceCreateError = await TestApi.ErrorAsync(
            crossTenantInvoice, HttpStatusCode.BadRequest);
        Assert.Equal("customer_not_found", invoiceCreateError.Code);

        var crossTenantPayment = await TestApi.PostAsync(ownerB, "/api/payments", new
        {
            customerId = customerA.Id,
            amount = 10,
            method = "Cash"
        });
        var paymentError = await TestApi.ErrorAsync(
            crossTenantPayment, HttpStatusCode.BadRequest);
        Assert.Equal("customer_not_found", paymentError.Code);

        var itemsB = await TestApi.SuccessAsync<ItemDto[]>(
            await TestApi.GetAsync(ownerB, "/api/items"));
        Assert.DoesNotContain(itemsB, item => item.Id == itemA.Id);

        var invoicesB = await TestApi.SuccessAsync<InvoiceListDto[]>(
            await TestApi.GetAsync(ownerB, $"/api/invoices?customerId={customerA.Id}"));
        Assert.Empty(invoicesB);

        // The owner of the row still sees it.
        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.GetAsync(ownerA, $"/api/items/{itemA.Id}")).StatusCode);
    }
}
