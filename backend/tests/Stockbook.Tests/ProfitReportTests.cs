using Stockbook.Application.Reports;

namespace Stockbook.Tests;

public class ProfitReportTests
{
    private static readonly Guid ItemA = Guid.NewGuid();
    private static readonly Guid ItemB = Guid.NewGuid();

    [Fact]
    public void Day_week_and_month_grouping_group_weeks_from_monday()
    {
        var monday = new DateOnly(2026, 11, 2);
        var sunday = monday.AddDays(6);
        var nextMonday = monday.AddDays(7);
        var nextMonth = new DateOnly(2026, 12, 1);
        var events = new[]
        {
            Sale(monday, ItemA, 10, 100, 60),
            Sale(sunday, ItemA, 10, 100, 60),
            Sale(nextMonday, ItemA, 10, 100, 60),
            Sale(nextMonth, ItemA, 10, 100, 60)
        };

        var days = ProfitReportBuilder.Build(monday, nextMonth, "day", events, []);
        Assert.Equal(4, days.Rows.Count);
        Assert.Equal(monday, days.Rows[0].PeriodStart);

        var weeks = ProfitReportBuilder.Build(monday, nextMonth, "week", events, []);
        Assert.Equal(3, weeks.Rows.Count);
        Assert.Equal(monday, weeks.Rows[0].PeriodStart);
        Assert.Equal(200m, weeks.Rows[0].Revenue);
        Assert.Equal(nextMonday, weeks.Rows[1].PeriodStart);
        Assert.Equal("Week of 2026-11-02", weeks.Rows[0].PeriodLabel);

        var months = ProfitReportBuilder.Build(monday, nextMonth, "month", events, []);
        Assert.Equal(2, months.Rows.Count);
        Assert.Equal(new DateOnly(2026, 11, 1), months.Rows[0].PeriodStart);
        Assert.Equal(new DateOnly(2026, 12, 1), months.Rows[1].PeriodStart);
        Assert.Equal("2026-11", months.Rows[0].PeriodLabel);
    }

    [Fact]
    public void Void_is_a_negative_on_the_void_day_and_all_rows_reconcile()
    {
        var issue = new DateOnly(2026, 11, 1);
        var voidDay = issue.AddDays(2);
        var events = new[]
        {
            Sale(issue, ItemA, 10, 100, 60),
            Void(voidDay, ItemA, 10, 100, 60)
        };

        var report = ProfitReportBuilder.Build(issue, voidDay, "day", events, []);

        Assert.Equal(2, report.Rows.Count);
        Assert.Equal(issue, report.Rows[0].PeriodStart);
        Assert.Equal(100m, report.Rows[0].Revenue);
        Assert.Equal(60m, report.Rows[0].CostOfGoods);
        Assert.Equal(40m, report.Rows[0].GrossProfit);

        Assert.Equal(voidDay, report.Rows[1].PeriodStart);
        Assert.Equal(-100m, report.Rows[1].Revenue);
        Assert.Equal(-60m, report.Rows[1].CostOfGoods);
        Assert.Equal(-40m, report.Rows[1].GrossProfit);

        Assert.Equal(100m, report.Summary.Revenue);
        Assert.Equal(60m, report.Summary.CostOfGoods);
        Assert.Equal(40m, report.Summary.GrossProfit);
        Assert.Equal(100m, report.Summary.VoidedRevenue);
        Assert.Equal(60m, report.Summary.VoidedCost);
        Assert.Equal(0m, report.Summary.NetGrossProfit);

        Assert.Equal(report.Summary.Revenue - report.Summary.VoidedRevenue,
            report.Rows.Sum(r => r.Revenue));
        Assert.Equal(report.Summary.CostOfGoods - report.Summary.VoidedCost,
            report.Rows.Sum(r => r.CostOfGoods));
        Assert.Equal(report.Summary.NetGrossProfit,
            report.Rows.Sum(r => r.GrossProfit));
        Assert.Equal(report.Summary.NetGrossProfit,
            report.Products.Sum(p => p.GrossProfit));
        Assert.Equal(report.Rows.Sum(r => r.Revenue),
            report.Products.Sum(p => p.Revenue));
    }

    [Fact]
    public void Lines_without_cost_lower_coverage_and_are_excluded_from_profit()
    {
        var day = new DateOnly(2026, 11, 1);
        var events = new[]
        {
            Sale(day, ItemA, 10, 100, 60),
            Sale(day, ItemB, 5, 50, null)
        };

        var report = ProfitReportBuilder.Build(day, day, "day", events, []);

        Assert.Equal(150m, report.Summary.Revenue);
        Assert.Equal(100m, report.Summary.RevenueWithCost);
        Assert.Equal(60m, report.Summary.CostOfGoods);
        Assert.Equal(40m, report.Summary.GrossProfit);
        Assert.Equal(1, report.Summary.LinesWithoutCost);
        Assert.Equal(0.6667m, report.Summary.CostCoveragePercent!.Value);
        Assert.Equal(0.4m, report.Summary.MarginPercent!.Value);
        Assert.Equal(2, report.Products.Count);
    }

    private static ProfitLineEvent Sale(
        DateOnly date, Guid itemId, decimal quantity, decimal revenue, decimal? cost) =>
        new(date, ProfitEventKind.Sale, itemId, $"Item {itemId:N}", "kg",
            quantity, revenue, cost);

    private static ProfitLineEvent Void(
        DateOnly date, Guid itemId, decimal quantity, decimal revenue, decimal? cost) =>
        new(date, ProfitEventKind.Void, itemId, $"Item {itemId:N}", "kg",
            quantity, revenue, cost);
}
