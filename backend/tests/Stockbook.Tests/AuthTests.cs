using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Stockbook.Api.Auth;
using Stockbook.Infrastructure.Persistence;
using Xunit;

namespace Stockbook.Tests;

public class AuthTests
{
    private static JwtOptions Options(string key) => new()
    {
        Issuer = "stockbook",
        Audience = "stockbook-api",
        Key = key,
        LifetimeHours = 8
    };

    private static string Key() => Convert.ToBase64String(Encoding.UTF8.GetBytes("0123456789abcdef0123456789abcdef"));

    private static AppUser User() => new()
    {
        Id = Guid.NewGuid(),
        UserName = "owner@dev.local",
        Email = "owner@dev.local",
        DisplayName = "Dev Owner",
        BusinessId = Guid.NewGuid(),
        SecurityStamp = "stamp-1"
    };

    [Fact]
    public void Token_carries_the_business_claim_and_user_id()
    {
        var user = User();
        var service = new JwtTokenService(Microsoft.Extensions.Options.Options.Create(Options(Key())));

        var (token, expiresAt) = service.Create(user, new[] { Roles.Owner });
        var parsed = new JwtSecurityTokenHandler().ReadJwtToken(token);

        Assert.Equal(user.BusinessId.ToString(), parsed.Claims.Single(c => c.Type == "businessId").Value);
        Assert.Equal(user.Id.ToString(), parsed.Claims.Single(c => c.Type == "sub").Value);
        Assert.Equal(user.SecurityStamp, parsed.Claims.Single(c => c.Type == "securityStamp").Value);
        Assert.Contains(parsed.Claims, c => c.Type == ClaimTypes.Role && c.Value == Roles.Owner);
        Assert.True(expiresAt > DateTime.UtcNow);
    }

    [Fact]
    public void Token_validates_with_the_same_key_and_fails_with_another()
    {
        var service = new JwtTokenService(Microsoft.Extensions.Options.Options.Create(Options(Key())));
        var (token, _) = service.Create(User(), new[] { Roles.Sales });

        var good = new TokenValidationParameters
        {
            ValidIssuer = "stockbook",
            ValidAudience = "stockbook-api",
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(Key())),
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true
        };
        new JwtSecurityTokenHandler().ValidateToken(token, good, out _);

        var bad = good.Clone();
        bad.IssuerSigningKey = new SymmetricSecurityKey(
            Encoding.UTF8.GetBytes(Convert.ToBase64String(Encoding.UTF8.GetBytes("ffffffffffffffffffffffffffffffff"))));

        Assert.ThrowsAny<SecurityTokenException>(
            () => new JwtSecurityTokenHandler().ValidateToken(token, bad, out _));
    }

    [Fact]
    public void Tenant_provider_reads_the_claim()
    {
        var businessId = Guid.NewGuid();
        var accessor = new FakeAccessor(BusinessId(businessId));

        Assert.Equal(businessId, new JwtTenantProvider(accessor).BusinessId);
    }

    [Fact]
    public void Tenant_provider_fails_loudly_without_the_claim()
    {
        var accessor = new FakeAccessor(new ClaimsPrincipal(new ClaimsIdentity()));

        Assert.Throws<InvalidOperationException>(() => new JwtTenantProvider(accessor).BusinessId);
    }

    private static ClaimsPrincipal BusinessId(Guid id) =>
        new(new ClaimsIdentity(new[] { new Claim("businessId", id.ToString()) }, "test"));

    private sealed class FakeAccessor : IHttpContextAccessor
    {
        public FakeAccessor(ClaimsPrincipal user) =>
            HttpContext = new DefaultHttpContext { User = user };

        public HttpContext? HttpContext { get; set; }
    }
}
