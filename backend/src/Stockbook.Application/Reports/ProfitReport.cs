using System.Globalization;

namespace Stockbook.Application.Reports;

public enum ProfitEventKind
{
    Sale = 1,
    Void = 2
}

/// <summary>
/// One side of a sale: either a line issued on <see cref="Date"/>, or the same line
/// reversed because its invoice was voided on <see cref="Date"/>. Revenue and cost are
/// already-rounded stored values; the report never re-derives them.
/// </summary>
public record ProfitLineEvent(
    DateOnly Date,
    ProfitEventKind Kind,
    Guid ItemId,
    string ItemName,
    string BaseUnit,
    decimal QuantityBase,
    decimal Revenue,
    decimal? LineCost);

public record ProfitCollection(string Method, decimal Amount);

public record ProfitSummary(
    decimal Revenue,
    decimal RevenueWithCost,
    decimal CostOfGoods,
    decimal GrossProfit,
    decimal? MarginPercent,
    decimal? CostCoveragePercent,
    int LinesWithoutCost,
    decimal VoidedRevenue,
    decimal VoidedCost,
    decimal NetGrossProfit,
    List<ProfitCollection> CollectionsByMethod,
    decimal CollectionsTotal);

public record ProfitPeriodRow(
    DateOnly PeriodStart,
    string PeriodLabel,
    decimal Revenue,
    decimal CostOfGoods,
    decimal GrossProfit,
    decimal? MarginPercent);

public record ProfitProductRow(
    Guid ItemId,
    string Name,
    string BaseUnit,
    decimal QuantityBase,
    decimal Revenue,
    decimal CostOfGoods,
    decimal GrossProfit,
    decimal? MarginPercent);

public record ProfitReport(
    ProfitSummary Summary,
    List<ProfitPeriodRow> Rows,
    List<ProfitProductRow> Products);

/// <summary>
/// Pure profit math. Meaning of the two-sided report:
/// <list type="bullet">
/// <item>An issued sale is revenue on its issue day, even if it is voided later.</item>
/// <item>A void is a NEGATIVE event on the day it happened, so past rows never move.</item>
/// <item>Only lines with a known cost contribute to gross profit; unknown-cost revenue
/// still counts in revenue, which is what lowers cost coverage.</item>
/// <item><c>NetGrossProfit</c> is gross profit on issued sales minus the profit reversed
/// by voids in the period. The period and product rows sum exactly to it.</item>
/// </list>
/// </summary>
public static class ProfitReportBuilder
{
    public static ProfitReport Build(
        DateOnly from,
        DateOnly to,
        string groupBy,
        IEnumerable<ProfitLineEvent> events,
        IEnumerable<ProfitCollection> collections)
    {
        var grouping = NormalizeGrouping(groupBy);
        var periods = new Dictionary<DateOnly, Totals>();
        var products = new Dictionary<Guid, ProductTotals>();
        var summary = new SummaryTotals();
        var collectionRows = collections
            .GroupBy(c => c.Method)
            .Select(g => new ProfitCollection(g.Key, g.Sum(x => x.Amount)))
            .OrderBy(c => c.Method, StringComparer.Ordinal)
            .ToList();

        foreach (var e in events)
        {
            var sign = e.Kind == ProfitEventKind.Sale ? 1 : -1;
            var periodStart = PeriodStart(e.Date, grouping);
            if (!periods.TryGetValue(periodStart, out var period))
                periods[periodStart] = period = new Totals();

            period.Add(sign, e.QuantityBase, e.Revenue, e.LineCost);

            if (!products.TryGetValue(e.ItemId, out var product))
                products[e.ItemId] = product = new ProductTotals(e.ItemName, e.BaseUnit);
            product.Add(sign, e.QuantityBase, e.Revenue, e.LineCost);

            summary.Add(e);
        }

        summary.Finish();

        var rows = periods
            .OrderBy(p => p.Key)
            .Select(p => new ProfitPeriodRow(
                p.Key,
                PeriodLabel(p.Key, grouping),
                p.Value.Revenue,
                p.Value.CostOfGoods,
                p.Value.GrossProfit,
                p.Value.MarginPercent))
            .ToList();

        var productRows = products
            .OrderBy(p => p.Value.Name, StringComparer.Ordinal)
            .ThenBy(p => p.Key)
            .Select(p => new ProfitProductRow(
                p.Key,
                p.Value.Name,
                p.Value.BaseUnit,
                p.Value.QuantityBase,
                p.Value.Revenue,
                p.Value.CostOfGoods,
                p.Value.GrossProfit,
                p.Value.MarginPercent))
            .ToList();

        return new ProfitReport(
            new ProfitSummary(
                summary.Revenue,
                summary.RevenueWithCost,
                summary.CostOfGoods,
                summary.GrossProfit,
                Percent(summary.GrossProfit, summary.RevenueWithCost),
                Percent(summary.RevenueWithCost, summary.Revenue),
                summary.LinesWithoutCost,
                summary.VoidedRevenue,
                summary.VoidedCost,
                summary.NetGrossProfit,
                collectionRows,
                collectionRows.Sum(c => c.Amount)),
            rows,
            productRows);
    }

    private static string NormalizeGrouping(string groupBy)
    {
        var grouping = groupBy.Trim().ToLowerInvariant();
        return grouping is "day" or "week" or "month"
            ? grouping
            : throw new ArgumentException(
                "groupBy must be day, week or month.", nameof(groupBy));
    }

    private static DateOnly PeriodStart(DateOnly date, string grouping) => grouping switch
    {
        "day" => date,
        // Monday-start week: DayOfWeek is Sunday=0, so shift it to Monday=0.
        "week" => date.AddDays(-(((int)date.DayOfWeek + 6) % 7)),
        "month" => new DateOnly(date.Year, date.Month, 1),
        _ => throw new ArgumentOutOfRangeException(nameof(grouping))
    };

    private static string PeriodLabel(DateOnly periodStart, string grouping) =>
        grouping switch
        {
            "day" => periodStart.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            "week" => "Week of " + periodStart.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            "month" => periodStart.ToString("yyyy-MM", CultureInfo.InvariantCulture),
            _ => periodStart.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
        };

    private static decimal? Percent(decimal numerator, decimal denominator) =>
        denominator == 0
            ? null
            : Math.Round(numerator / denominator, 4, MidpointRounding.AwayFromZero);

    private sealed class Totals
    {
        public decimal Revenue;
        public decimal RevenueWithCost;
        public decimal CostOfGoods;
        public decimal QuantityBase;

        public void Add(int sign, decimal quantity, decimal revenue, decimal? cost)
        {
            Revenue += sign * revenue;
            QuantityBase += sign * quantity;
            if (cost is { } knownCost)
            {
                RevenueWithCost += sign * revenue;
                CostOfGoods += sign * knownCost;
            }
        }

        public decimal GrossProfit => RevenueWithCost - CostOfGoods;
        public decimal? MarginPercent => Percent(GrossProfit, RevenueWithCost);
    }

    private sealed class ProductTotals
    {
        private readonly Totals _totals = new();

        public ProductTotals(string name, string baseUnit)
        {
            Name = name;
            BaseUnit = baseUnit;
        }

        public string Name { get; }
        public string BaseUnit { get; }
        public decimal QuantityBase => _totals.QuantityBase;
        public decimal Revenue => _totals.Revenue;
        public decimal CostOfGoods => _totals.CostOfGoods;
        public decimal GrossProfit => _totals.GrossProfit;
        public decimal? MarginPercent => _totals.MarginPercent;

        public void Add(int sign, decimal quantity, decimal revenue, decimal? cost) =>
            _totals.Add(sign, quantity, revenue, cost);
    }

    private sealed class SummaryTotals
    {
        public decimal Revenue;
        public decimal RevenueWithCost;
        public decimal CostOfGoods;
        public decimal VoidedRevenue;
        public decimal VoidedCost;
        public decimal VoidedRevenueWithCost;
        public int LinesWithoutCost;
        public decimal GrossProfit;
        public decimal NetGrossProfit;

        public void Add(ProfitLineEvent e)
        {
            if (e.Kind == ProfitEventKind.Sale)
            {
                Revenue += e.Revenue;
                if (e.LineCost is { } cost)
                {
                    RevenueWithCost += e.Revenue;
                    CostOfGoods += cost;
                }
                else
                {
                    LinesWithoutCost++;
                }
                return;
            }

            VoidedRevenue += e.Revenue;
            if (e.LineCost is { } voidedCost)
            {
                VoidedRevenueWithCost += e.Revenue;
                VoidedCost += voidedCost;
            }
        }

        public void Finish()
        {
            GrossProfit = RevenueWithCost - CostOfGoods;
            var voidedProfit = VoidedRevenueWithCost - VoidedCost;
            NetGrossProfit = GrossProfit - voidedProfit;
        }
    }
}
