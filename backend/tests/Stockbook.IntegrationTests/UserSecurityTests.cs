using System.Net;
using System.Net.Http.Headers;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class UserSecurityTests
{
    private readonly IntegrationFixture _fixture;

    public UserSecurityTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Deactivated_user_cannot_login_and_an_open_token_stops_working()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var created = await TestData.CreateUserAsync(owner, "Sales");

        var oldToken = await _fixture.LoginTokenAsync(created.Email, created.Password);
        using var userClient = _fixture.ClientForToken(oldToken);
        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.GetAsync(userClient, "/api/items")).StatusCode);

        using var request = new HttpRequestMessage(
            HttpMethod.Patch, $"/api/users/{created.User.Id}/deactivate");
        var deactivated = await owner.SendAsync(request);
        Assert.Equal(HttpStatusCode.NoContent, deactivated.StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized,
            (await TestApi.GetAsync(userClient, "/api/items")).StatusCode);

        using var login = _fixture.CreateClient();
        var loginResponse = await TestApi.PostAsync(login, "/api/auth/login", new
        {
            email = created.Email,
            password = created.Password
        });
        var loginError = await TestApi.ErrorAsync(loginResponse, HttpStatusCode.Unauthorized);
        Assert.Equal("invalid_credentials", loginError.Code);

        // Deactivate is idempotent.
        using var again = new HttpRequestMessage(
            HttpMethod.Patch, $"/api/users/{created.User.Id}/deactivate");
        Assert.Equal(HttpStatusCode.NoContent, (await owner.SendAsync(again)).StatusCode);
    }

    [Fact]
    public async Task Role_change_invalidates_the_old_token_and_the_new_role_applies()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var created = await TestData.CreateUserAsync(owner, "Sales");

        var oldToken = await _fixture.LoginTokenAsync(created.Email, created.Password);
        using var oldClient = _fixture.ClientForToken(oldToken);
        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.GetAsync(oldClient, "/api/items")).StatusCode);

        var changed = await TestApi.PatchAsync(owner, $"/api/users/{created.User.Id}/role",
            new { role = "Warehouse" });
        Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized,
            (await TestApi.GetAsync(oldClient, "/api/items")).StatusCode);

        var newToken = await _fixture.LoginTokenAsync(created.Email, created.Password);
        using var newClient = _fixture.ClientForToken(newToken);
        var me = await TestApi.SuccessAsync<MeDto>(
            await TestApi.GetAsync(newClient, "/api/auth/me"));
        Assert.Equal("Warehouse", me.Role);

        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.GetAsync(newClient, "/api/items")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await TestApi.GetAsync(newClient, "/api/customers")).StatusCode);
    }

    [Fact]
    public async Task Password_reset_invalidates_the_old_token_and_both_passwords_are_checked()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var created = await TestData.CreateUserAsync(owner, "Sales");
        var oldToken = await _fixture.LoginTokenAsync(created.Email, created.Password);
        using var oldClient = _fixture.ClientForToken(oldToken);

        const string newPassword = "New-Password-456!";
        var reset = await TestApi.PostAsync(owner,
            $"/api/users/{created.User.Id}/reset-password",
            new { newPassword });
        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized,
            (await TestApi.GetAsync(oldClient, "/api/items")).StatusCode);

        using var login = _fixture.CreateClient();
        var oldPassword = await TestApi.PostAsync(login, "/api/auth/login", new
        {
            email = created.Email,
            password = created.Password
        });
        await TestApi.ErrorAsync(oldPassword, HttpStatusCode.Unauthorized);

        var newToken = await _fixture.LoginTokenAsync(created.Email, newPassword);
        using var newClient = _fixture.ClientForToken(newToken);
        Assert.Equal(HttpStatusCode.OK,
            (await TestApi.GetAsync(newClient, "/api/items")).StatusCode);
    }

    [Fact]
    public async Task Owner_cannot_deactivate_the_last_owner_or_change_their_own_role()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var ownerId = _fixture.UserId("owner@test.local");

        var response = await TestApi.PatchAsync(owner, $"/api/users/{ownerId}/role",
            new { role = "Sales" });
        var error = await TestApi.ErrorAsync(response, HttpStatusCode.BadRequest);
        Assert.Equal("cannot_change_own_role", error.Code);

        using var request = new HttpRequestMessage(
            HttpMethod.Patch, $"/api/users/{ownerId}/deactivate");
        var deactivate = await owner.SendAsync(request);
        var deactivateError = await TestApi.ErrorAsync(deactivate, HttpStatusCode.BadRequest);
        Assert.Equal("cannot_deactivate_self", deactivateError.Code);
    }
}
