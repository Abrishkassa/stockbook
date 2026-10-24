using System.Text.Json.Serialization;

namespace Stockbook.Api.Errors;

/// <summary>
/// The single error body returned by every endpoint. <see cref="Field"/> is omitted when
/// the error is not about one request field, so the frontend can rely on the same shape
/// whether a validation, authentication or unexpected error happened.
/// </summary>
public sealed class ApiError
{
    public ApiError(string code, string message, string? field = null)
    {
        Code = code;
        Message = message;
        Field = field;
    }

    public string Code { get; }

    public string Message { get; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Field { get; }
}
