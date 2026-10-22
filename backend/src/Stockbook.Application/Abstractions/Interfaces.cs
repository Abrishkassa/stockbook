namespace Stockbook.Application.Abstractions;

/// <summary>Resolves the current business (tenant). DEV: from a header. PROD: from the JWT claim.</summary>
public interface ITenantProvider
{
    Guid BusinessId { get; }
}

/// <summary>Sends a message to an owner. Telegram first; SMS can be added later behind the same interface.</summary>
public interface INotifier
{
    Task SendAsync(string recipient, string message, CancellationToken ct = default);
}
