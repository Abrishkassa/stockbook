using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace Stockbook.Api.Errors;

/// <summary>Factory for controller results and for the auth/exception middleware.</summary>
public static class ApiErrorResults
{
    public static ObjectResult BadRequest(string code, string message, string? field = null) =>
        Create(StatusCodes.Status400BadRequest, code, message, field);

    public static ObjectResult Unauthorized(string code, string message) =>
        Create(StatusCodes.Status401Unauthorized, code, message);

    public static ObjectResult Forbidden(string code, string message) =>
        Create(StatusCodes.Status403Forbidden, code, message);

    public static ObjectResult NotFound(string code, string message) =>
        Create(StatusCodes.Status404NotFound, code, message);

    public static ObjectResult Conflict(string code, string message, string? field = null) =>
        Create(StatusCodes.Status409Conflict, code, message, field);

    public static ObjectResult Create(
        int statusCode, string code, string message, string? field = null) =>
        new(new ApiError(code, message, field)) { StatusCode = statusCode };

    public static Task WriteAsync(
        HttpResponse response,
        int statusCode,
        string code,
        string message,
        string? field = null,
        CancellationToken ct = default)
    {
        response.StatusCode = statusCode;
        response.ContentType = "application/json; charset=utf-8";
        return response.WriteAsJsonAsync(new ApiError(code, message, field), ct);
    }

    /// <summary>
    /// Model-binding keys look like <c>$.lines[0].quantity</c> or <c>req.amount</c>. The
    /// frontend only needs the property name it can highlight, so return the last segment.
    /// </summary>
    public static string? FieldFromModelStateKey(string? key)
    {
        if (string.IsNullOrWhiteSpace(key)) return null;

        var part = key.TrimStart('$', '.').Split('.', StringSplitOptions.RemoveEmptyEntries).LastOrDefault();
        if (string.IsNullOrWhiteSpace(part)) return null;

        // Remove an array index such as lines[0] and camel-case the C# property name.
        var bracket = part.IndexOf('[');
        if (bracket >= 0) part = part[..bracket];
        return string.IsNullOrWhiteSpace(part)
            ? null
            : JsonNamingPolicy.CamelCase.ConvertName(part);
    }
}
