using Stockbook.Domain.Entities;

namespace Stockbook.Infrastructure.Persistence;

/// <summary>
/// Remembers one successful create request so a retry with the same Idempotency-Key can
/// return the original response instead of creating a second invoice or payment. Keyed by
/// (BusinessId, Operation, Key); the unique index is what makes concurrent retries safe.
/// </summary>
public class IdempotencyRecord : TenantEntity
{
    public const string UniqueIndexName = "UX_IdempotencyKeys_BusinessId_Operation_Key";

    public string Operation { get; set; } = "";
    public string Key { get; set; } = "";
    public Guid? UserId { get; set; }

    /// <summary>SHA-256 of the canonical request JSON; a different body is a conflict.</summary>
    public string RequestHash { get; set; } = "";

    public int StatusCode { get; set; }
    public string ResponseJson { get; set; } = "";
    public Guid? ResourceId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
