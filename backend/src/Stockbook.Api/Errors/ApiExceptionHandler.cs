using Microsoft.AspNetCore.Diagnostics;

namespace Stockbook.Api.Errors;

/// <summary>
/// Last line of defence: no endpoint may leak a stack trace or an HTML error page. The
/// detail is logged, the caller gets the same {code,message} shape as every other error.
/// </summary>
public sealed class ApiExceptionHandler : IExceptionHandler
{
    private readonly ILogger<ApiExceptionHandler> _logger;

    public ApiExceptionHandler(ILogger<ApiExceptionHandler> logger) => _logger = logger;

    public async ValueTask<bool> TryHandleAsync(
        HttpContext httpContext, Exception exception, CancellationToken ct)
    {
        _logger.LogError(exception,
            "Unhandled exception for {Method} {Path}",
            httpContext.Request.Method, httpContext.Request.Path);

        // If the response has already started, writing another body would corrupt it.
        if (httpContext.Response.HasStarted) return false;

        await ApiErrorResults.WriteAsync(
            httpContext.Response,
            StatusCodes.Status500InternalServerError,
            "unexpected_error",
            "Something went wrong. Please try again.",
            ct: ct);

        return true;
    }
}
