using Stockbook.Application.Abstractions;

namespace Stockbook.Api.Auth;

/// <summary>
/// Replaces the dev header: the business now comes from the signed token, so a caller
/// cannot pick someone else's tenant by editing a request header.
/// </summary>
public class JwtTenantProvider : ITenantProvider
{
    public const string ClaimType = "businessId";

    private readonly IHttpContextAccessor _http;

    public JwtTenantProvider(IHttpContextAccessor http) => _http = http;

    /// <summary>
    /// Fails loudly instead of returning <see cref="Guid.Empty"/>. A silent empty tenant makes
    /// every query return no rows, so the bug would surface far from its cause.
    /// </summary>
    public Guid BusinessId
    {
        get
        {
            var value = _http.HttpContext?.User.FindFirst(ClaimType)?.Value;

            if (!Guid.TryParse(value, out var id) || id == Guid.Empty)
                throw new InvalidOperationException(
                    "The authenticated user has no valid 'businessId' claim. Log in again.");

            return id;
        }
    }
}
