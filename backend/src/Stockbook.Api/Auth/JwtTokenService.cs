using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Auth;

/// <summary>
/// Turns a logged-in user into a signed token. Besides the standard identity claims it
/// carries <c>businessId</c> (tenant scoping), the user's role (authorization) and the
/// current security stamp. The stamp is checked against the database on every request, so
/// deactivation, a password reset or a role change invalidates tokens already handed out.
/// </summary>
public class JwtTokenService
{
    public const string SecurityStampClaim = "securityStamp";

    private readonly JwtOptions _options;

    public JwtTokenService(IOptions<JwtOptions> options) => _options = options.Value;

    public (string Token, DateTime ExpiresAt) Create(AppUser user, IEnumerable<string> roles)
    {
        var expiresAt = DateTime.UtcNow.AddHours(_options.LifetimeHours);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email ?? ""),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
            new(JwtTenantProvider.ClaimType, user.BusinessId.ToString()),
            new("name", user.DisplayName),
            new(SecurityStampClaim, user.SecurityStamp ?? "")
        };
        claims.AddRange(roles.Select(role => new Claim(ClaimTypes.Role, role)));

        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_options.Key)),
            SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _options.Issuer,
            audience: _options.Audience,
            claims: claims,
            expires: expiresAt,
            signingCredentials: credentials);

        return (new JwtSecurityTokenHandler().WriteToken(token), expiresAt);
    }
}
