using Stockbook.Application.Abstractions;

namespace Stockbook.Api.Services;

/// <summary>
/// DEV ONLY. Reads the tenant from an "X-Business-Id" request header so you can build and test
/// before auth exists. Week 1 task: replace this with a provider that reads the BusinessId claim
/// from the authenticated user's JWT, then delete the header path completely.
/// </summary>
public class HeaderTenantProvider : ITenantProvider
{
    private readonly IHttpContextAccessor _http;

    public HeaderTenantProvider(IHttpContextAccessor http) => _http = http;

    public Guid BusinessId
    {
        get
        {
            var value = _http.HttpContext?.Request.Headers["X-Business-Id"].FirstOrDefault();
            return Guid.TryParse(value, out var id) ? id : Guid.Empty;
        }
    }
}
