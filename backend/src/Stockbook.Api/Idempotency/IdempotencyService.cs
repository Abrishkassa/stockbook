using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Idempotency;

public static class IdempotencyOperations
{
    public const string InvoiceCreate = "invoice.create";
    public const string PaymentCreate = "payment.create";
    public const string StockReceive = "stock.receive";
    public const string StockReceipt = "stock.receipt";
    public const string StockAdjust = "stock.adjust";
    public const string CollectionSubmit = "collection.submit";

    public static string? Location(string operation, Guid? resourceId) => operation switch
    {
        InvoiceCreate when resourceId is not null => $"/api/invoices/{resourceId}",
        PaymentCreate when resourceId is not null => $"/api/payments/{resourceId}",
        _ => null
    };
}

/// <summary>
/// A 24-hour replay cache for the create endpoints that move money or stock. The record
/// is written in the same database transaction as the invoice, payment or movement, so a
/// crash cannot leave a key marked as used without its resource.
/// </summary>
public sealed class IdempotencyService
{
    public const string HeaderName = "Idempotency-Key";
    private static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly AppDbContext _db;
    public IdempotencyService(AppDbContext db) => _db = db;

    /// <summary>Absent header is allowed; an empty or over-long one is a validation error.</summary>
    public static bool TryReadKey(HttpRequest request, out string? key, out string? error)
    {
        key = null;
        error = null;

        if (!request.Headers.TryGetValue(HeaderName, out var values)) return true;

        var value = values.ToString().Trim();
        if (value.Length == 0)
        {
            error = "Idempotency-Key cannot be empty.";
            return false;
        }
        if (value.Length > 100)
        {
            error = "Idempotency-Key cannot be longer than 100 characters.";
            return false;
        }

        key = value;
        return true;
    }

    public static string HashRequest<T>(T request)
    {
        var json = JsonSerializer.Serialize(request, JsonOptions);
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(json)))
            .ToLowerInvariant();
    }

    /// <summary>
    /// Returns a live record, or null when the key is unused/expired. An expired row is
    /// deleted so the same key can be reused after 24 hours.
    /// </summary>
    public async Task<IdempotencyRecord?> FindAsync(
        string operation, string key, CancellationToken ct)
    {
        var record = await _db.IdempotencyKeys.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Operation == operation && x.Key == key, ct);
        if (record is null) return null;

        if (record.CreatedAt < DateTime.UtcNow.Subtract(Lifetime))
        {
            await _db.IdempotencyKeys
                .Where(x => x.Id == record.Id)
                .ExecuteDeleteAsync(ct);
            return null;
        }

        return record;
    }

    public IdempotencyRecord Start(
        string operation, string key, string requestHash, Guid userId) => new()
    {
        Operation = operation,
        Key = key,
        RequestHash = requestHash,
        UserId = userId,
        CreatedAt = DateTime.UtcNow
    };

    /// <summary>Fill the record before the same SaveChanges that inserts the resource.</summary>
    public void Complete(
        IdempotencyRecord record, int statusCode, object response, Guid resourceId)
    {
        record.StatusCode = statusCode;
        record.ResourceId = resourceId;
        record.ResponseJson = JsonSerializer.Serialize(response, JsonOptions);
    }
}
