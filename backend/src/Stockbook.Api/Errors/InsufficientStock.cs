using Microsoft.AspNetCore.Mvc;

namespace Stockbook.Api.Errors;

/// <summary>One item that does not have enough stock for the requested transaction.</summary>
public sealed record InsufficientStockDetail(
    Guid ItemId,
    string Name,
    decimal Requested,
    decimal Available,
    string BaseUnit);

public static class InsufficientStock
{
    public const string Code = "insufficient_stock";

    public static ObjectResult Result(
        IReadOnlyCollection<InsufficientStockDetail> details,
        string message = "Not enough stock to save this transaction.") =>
        ApiErrorResults.Conflict(Code, message, details: details);
}
