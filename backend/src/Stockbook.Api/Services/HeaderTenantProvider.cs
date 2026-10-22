using Stockbook.Application.Abstractions;

namespace Stockbook.Api.Services;

/// <summary>
/// DEV ONLY. Reads the tenant from an "X-Business-Id" request header so you can build and test
/// before auth exists. Week 1 task: replace this with a provider that reads the BusinessId claim
/// from the authenticated user's JWT, then delete the header path completely.
/// </summary>
public class HeaderTenantProvider : ITenantProvider
{
    public const string HeaderName = "X-Business-Id";

    private readonly IHttpContextAccessor _http;

    public HeaderTenantProvider(IHttpContextAccessor http) => _http = http;

    /// <summary>
    /// Fails loudly instead of returning <see cref="Guid.Empty"/>. A silent empty tenant makes every
    /// query return no rows and every insert land in a business that does not exist, so the bug
    /// surfaces far from its cause.
    /// </summary>
    public Guid BusinessId
    {
        get
        {
            var value = _http.HttpContext?.Request.Headers[HeaderName].FirstOrDefault();

            if (string.IsNullOrWhiteSpace(value))
                throw new InvalidOperationException(
                    $"Missing required '{HeaderName}' header. Send the business id as a GUID, " +
                    $"for example: {HeaderName}: 3f2504e0-4f89-11d3-9a0c-0305e82c3301");

            if (!Guid.TryParse(value, out var id) || id == Guid.Empty)
                throw new InvalidOperationException(
                    $"Invalid '{HeaderName}' header value '{value}'. Expected a non-empty GUID.");

            return id;
        }
    }
}
