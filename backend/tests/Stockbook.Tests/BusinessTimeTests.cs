using Stockbook.Application.Reports;

namespace Stockbook.Tests;

public class BusinessTimeTests
{
    private static DateTime Utc(int y, int m, int d, int h = 0, int min = 0, int s = 0) =>
        new(y, m, d, h, min, s, DateTimeKind.Utc);

    [Fact]
    public void A_business_day_is_UTC_plus_three()
    {
        var (start, end) = BusinessTime.DayRangeUtc(new DateOnly(2026, 10, 24));

        Assert.Equal(Utc(2026, 10, 23, 21), start);
        Assert.Equal(Utc(2026, 10, 24, 21), end);
        Assert.Equal(DateTimeKind.Utc, start.Kind);
        Assert.Equal(DateTimeKind.Utc, end.Kind);
    }

    [Fact]
    public void Today_flips_at_21_UTC_not_at_midnight_UTC()
    {
        Assert.Equal(new DateOnly(2026, 10, 23), BusinessTime.Today(Utc(2026, 10, 23, 20, 59, 59)));
        Assert.Equal(new DateOnly(2026, 10, 24), BusinessTime.Today(Utc(2026, 10, 23, 21, 0, 0)));
    }

    [Fact]
    public void Day_range_crosses_the_year_boundary()
    {
        var (start, end) = BusinessTime.DayRangeUtc(new DateOnly(2026, 1, 1));

        Assert.Equal(Utc(2025, 12, 31, 21), start);
        Assert.Equal(Utc(2026, 1, 1, 21), end);
    }

    [Fact]
    public void A_late_UTC_timestamp_has_already_changed_date_in_Addis()
    {
        // 23:30 UTC on the 23rd is 02:30 on the 24th in Addis Ababa.
        var local = BusinessTime.ToLocal(Utc(2026, 10, 23, 23, 30));

        Assert.Equal(new DateTime(2026, 10, 24, 2, 30, 0), local);
        Assert.Equal(new DateOnly(2026, 10, 24), BusinessTime.LocalDate(Utc(2026, 10, 23, 23, 30)));
    }
}
