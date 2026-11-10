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

    public static ObjectResult Conflict(
        string code, string message, string? field = null, object? details = null) =>
        Create(StatusCodes.Status409Conflict, code, message, field, details);

    public static ObjectResult Create(
        int statusCode, string code, string message, string? field = null,
        object? details = null) =>
        new(new ApiError(code, message, field, details)) { StatusCode = statusCode };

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
        if (string.IsNullOrWhiteSpace(part) || part is "req" or "request") return null;

        return JsonNamingPolicy.CamelCase.ConvertName(part);
    }

    /// <summary>
    /// A JSON conversion failure is attached to the whole action parameter, but the
    /// message still names the real property ("Path: $.amount"). Recover that name so a
    /// frontend can highlight the input instead of showing a field called "req".
    /// </summary>
    public static string? FieldFromMessage(string? message)
    {
        if (string.IsNullOrWhiteSpace(message)) return null;

        const string marker = "Path: $.";
        var start = message.IndexOf(marker, StringComparison.Ordinal);
        if (start < 0) return null;

        var path = message[(start + marker.Length)..];
        var end = path.IndexOfAny(new[] { ' ', '|', '\r', '\n', ',' });
        if (end >= 0) path = path[..end];
        return FieldFromModelStateKey(path);
    }
}
