using Stockbook.Application.Reports;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;

namespace Stockbook.Tests;

public class ItemTests
{
    private static Item Cement() => new()
    {
        Name = "Cement", BaseUnit = "kg",
        Conversions = { new UnitConversion { UnitName = "bag", FactorToBase = 50 },
                        new UnitConversion { UnitName = "ton", FactorToBase = 1000 } }
    };

    [Fact] public void Converts_bags_to_base_unit() => Assert.Equal(150, Cement().ToBase(3, "bag"));
    [Fact] public void Converts_tons_to_base_unit() => Assert.Equal(2000, Cement().ToBase(2, "ton"));
    [Fact] public void Base_unit_is_case_insensitive() => Assert.Equal(7, Cement().ToBase(7, "KG"));
    [Fact] public void Unknown_unit_throws() => Assert.Throws<InvalidOperationException>(() => Cement().ToBase(1, "box"));
}

public class StockLedgerTests
{
    private static readonly Guid ItemId = Guid.NewGuid();
    private static readonly DateTime T0 = new(2026, 10, 1, 8, 0, 0, DateTimeKind.Utc);

    private static List<StockMovement> Sample() => new()
    {
        new() { ItemId = ItemId, Quantity = 1000, Type = MovementType.Received, OccurredAt = T0 },
        new() { ItemId = ItemId, Quantity = -250, Type = MovementType.Sold, OccurredAt = T0.AddDays(1) },
        new() { ItemId = ItemId, Quantity = -50, Type = MovementType.Adjusted, Reason = "damaged bag", OccurredAt = T0.AddDays(2) },
    };

    [Fact] public void Balance_is_sum_of_movements() => Assert.Equal(700, StockCalculator.Balances(Sample())[ItemId]);

    [Fact]
    public void Bin_card_has_running_balance_in_time_order()
    {
        var card = StockCalculator.BinCard(Sample().AsEnumerable().Reverse());
        Assert.Equal(new[] { 1000m, 750m, 700m }, card.Select(c => c.RunningBalance).ToArray());
    }

    [Fact] public void Adjustment_requires_a_reason() =>
        Assert.Throws<ArgumentException>(() => StockMovement.Adjust(ItemId, -5, "  ", null));

    [Fact] public void Sale_must_be_positive() =>
        Assert.Throws<ArgumentException>(() => StockMovement.Sell(ItemId, 0, null));

    [Fact] public void Sale_is_negative_in_the_ledger() =>
        Assert.Equal(-10, StockMovement.Sell(ItemId, 10, null).Quantity);
}

public class CreditAgingTests
{
    private static readonly DateTime AsOf = new(2026, 10, 22);

    private static Invoice Inv(int daysAgo, decimal total, InvoiceType type = InvoiceType.Credit) => new()
    {
        IssuedAt = AsOf.AddDays(-daysAgo), Type = type,
        Lines = { new InvoiceLine { ItemId = Guid.NewGuid(), Quantity = 1, UnitPrice = total } }
    };

    [Fact]
    public void Buckets_by_age_and_ignores_cash_invoices()
    {
        var r = CreditAging.Calculate(new[] { Inv(100, 1000), Inv(45, 500), Inv(5, 300), Inv(3, 999, InvoiceType.Cash) },
            Array.Empty<Payment>(), AsOf);
        Assert.Equal(new AgingReport(300, 500, 0, 1000), r);
        Assert.Equal(1800, r.Total);
        Assert.Equal(1500, r.Overdue);
    }

    [Fact]
    public void Payments_clear_the_oldest_invoices_first()
    {
        var r = CreditAging.Calculate(new[] { Inv(100, 1000), Inv(45, 500), Inv(5, 300) },
            new[] { new Payment { Amount = 1200 } }, AsOf);
        Assert.Equal(new AgingReport(300, 300, 0, 0), r);
    }
}

public class DailySummaryTests
{
    [Fact]
    public void Summarises_sales_collections_and_adjustments()
    {
        var cash = new Invoice { Type = InvoiceType.Cash, Lines = { new InvoiceLine { Quantity = 1, UnitPrice = 999 } } };
        var credit = new Invoice { Type = InvoiceType.Credit, Lines = { new InvoiceLine { Quantity = 2, UnitPrice = 900 } } };
        var movements = new[] { StockMovement.Adjust(Guid.NewGuid(), -5, "damaged", null) };

        var s = DailySummaryBuilder.Build(new DateOnly(2026, 10, 22), new[] { cash, credit },
            new[] { new Payment { Amount = 1200 } }, movements, 2, new AgingReport(600, 0, 0, 0));

        Assert.Equal(999, s.CashSales);
        Assert.Equal(1800, s.CreditSales);
        Assert.Equal(1200, s.Collections);
        Assert.Equal(1, s.AdjustmentCount);
        Assert.Contains("daily summary 2026-10-22", DailySummaryBuilder.ToMessage(s, "Demo"));
    }
}
