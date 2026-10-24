using System.Net;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class ErrorShapeTests
{
    private readonly IntegrationFixture _fixture;

    public ErrorShapeTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Missing_and_invalid_tokens_share_the_401_shape()
    {
        using var anonymous = _fixture.CreateClient();
        var missing = await TestApi.GetAsync(anonymous, "/api/items");
        var missingError = await TestApi.ErrorAsync(missing, HttpStatusCode.Unauthorized);
        Assert.Equal("unauthorized", missingError.Code);
        Assert.Null(missingError.Field);

        using var invalid = _fixture.ClientForToken("not-a-token");
        var invalidResponse = await TestApi.GetAsync(invalid, "/api/items");
        var invalidError = await TestApi.ErrorAsync(invalidResponse, HttpStatusCode.Unauthorized);
        Assert.Equal("unauthorized", invalidError.Code);
        Assert.Null(invalidError.Field);
    }

    [Fact]
    public async Task Forbidden_and_not_found_use_the_same_shape()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");

        var forbidden = await TestApi.GetAsync(sales, "/api/users");
        var forbiddenError = await TestApi.ErrorAsync(forbidden, HttpStatusCode.Forbidden);
        Assert.Equal("forbidden", forbiddenError.Code);
        Assert.Null(forbiddenError.Field);

        var notFound = await TestApi.GetAsync(owner, $"/api/items/{Guid.NewGuid()}");
        var notFoundError = await TestApi.ErrorAsync(notFound, HttpStatusCode.NotFound);
        Assert.Equal("item_not_found", notFoundError.Code);
        Assert.Null(notFoundError.Field);
    }

    [Fact]
    public async Task Hand_written_validation_errors_name_the_field()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");

        var response = await TestApi.PostAsync(owner, "/api/items", new
        {
            name = "",
            sku = "X",
            baseUnit = "kg",
            reorderLevel = 0,
            conversions = Array.Empty<object>()
        });

        var error = await TestApi.ErrorAsync(response, HttpStatusCode.BadRequest);
        Assert.Equal("validation_error", error.Code);
        Assert.Equal("name", error.Field);
    }

    [Fact]
    public async Task Model_binding_errors_are_normalized_too()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var customer = await TestData.CreateCustomerAsync(owner);

        var response = await TestApi.PostAsync(owner, "/api/payments", new
        {
            customerId = customer.Id,
            amount = "not-a-number",
            method = "Cash"
        });

        var error = await TestApi.ErrorAsync(response, HttpStatusCode.BadRequest);
        Assert.Equal("validation_error", error.Code);
        Assert.Equal("amount", error.Field);
    }

    [Fact]
    public async Task Unknown_route_is_a_404_with_the_shared_shape()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var response = await TestApi.GetAsync(owner, "/api/does-not-exist");

        var error = await TestApi.ErrorAsync(response, HttpStatusCode.NotFound);
        Assert.Equal("not_found", error.Code);
        Assert.Null(error.Field);
    }
}
