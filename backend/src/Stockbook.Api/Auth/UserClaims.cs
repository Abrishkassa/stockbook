using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace Stockbook.Api.Auth;

public static class UserClaims
{
    /// <summary>
    /// The validated principal normally maps "sub" to NameIdentifier. Fall back to the raw
    /// "sub" so this keeps working if inbound claim mapping is ever turned off.
    /// </summary>
    public static Guid GetUserId(this ClaimsPrincipal user)
    {
        var value = user.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? user.FindFirstValue(JwtRegisteredClaimNames.Sub);

        return Guid.TryParse(value, out var id)
            ? id
            : throw new InvalidOperationException("The authenticated principal has no user id claim.");
    }
}
