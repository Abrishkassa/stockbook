namespace Stockbook.Api;

internal static class Dates
{
    /// <summary>
    /// JSON dates without an offset are treated as UTC. Without this, a client in Hawassa
    /// (UTC+3) sending "2026-10-22T10:00:00" would silently shift the timestamp by 3 hours.
    /// </summary>
    public static DateTime AsUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
    };
}
