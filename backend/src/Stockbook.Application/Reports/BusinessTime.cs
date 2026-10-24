namespace Stockbook.Application.Reports;

/// <summary>
/// The business day is the Ethiopian day: Africa/Addis_Ababa, UTC+3 all year (Ethiopia
/// has no daylight saving). Timestamps are stored in UTC, so "2026-10-24" means
/// 2026-10-23T21:00Z up to (but not including) 2026-10-24T21:00Z.
/// </summary>
public static class BusinessTime
{
    public const string TimeZoneId = "Africa/Addis_Ababa";

    private static readonly TimeZoneInfo Zone = ResolveZone();

    /// <summary>First instant of the local day, expressed in UTC.</summary>
    public static DateTime StartOfDayUtc(DateOnly date)
    {
        // ConvertTimeToUtc wants an Unspecified DateTime for a local wall-clock time.
        var localMidnight = DateTime.SpecifyKind(date.ToDateTime(TimeOnly.MinValue), DateTimeKind.Unspecified);
        var utc = TimeZoneInfo.ConvertTimeToUtc(localMidnight, Zone);
        return DateTime.SpecifyKind(utc, DateTimeKind.Utc);
    }

    /// <summary>Half-open UTC range [start, end) for one local business day.</summary>
    public static (DateTime StartUtc, DateTime EndUtc) DayRangeUtc(DateOnly date) =>
        (StartOfDayUtc(date), StartOfDayUtc(date.AddDays(1)));

    /// <summary>The local date at a given UTC instant. 21:30Z is already tomorrow in Addis.</summary>
    public static DateOnly Today(DateTime utcNow) => LocalDate(utcNow);

    /// <summary>Stored UTC timestamp as Addis wall-clock time (Kind Unspecified).</summary>
    public static DateTime ToLocal(DateTime utc) =>
        TimeZoneInfo.ConvertTimeFromUtc(AsUtc(utc), Zone);

    public static DateOnly LocalDate(DateTime utc) => DateOnly.FromDateTime(ToLocal(utc));

    private static DateTime AsUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
    };

    private static TimeZoneInfo ResolveZone()
    {
        // IANA ids work on Linux, containers and .NET 8 on Windows with ICU. Windows also
        // has a stable id, which is the fallback for machines without the IANA database.
        foreach (var id in new[] { TimeZoneId, "E. Africa Standard Time" })
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(id);
            }
            catch (TimeZoneNotFoundException)
            {
                // Try the next id.
            }
        }

        throw new InvalidOperationException(
            "The Africa/Addis_Ababa time zone is not available on this machine.");
    }
}
