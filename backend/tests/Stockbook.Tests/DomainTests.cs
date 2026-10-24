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
    [Fact] public void Factor_for_base_unit_is_one() => Assert.Equal(1, Cement().FactorFor("KG"));
    [Fact] public void Factor_for_a_conversion_is_returned() => Assert.Equal(50, Cement().FactorFor("bag"));
}

public class InvoiceLineTests
{
    private static Item Cement() => new()
    {
        Name = "Cement", BaseUnit = "kg",
        Conversions = { new UnitConversion { UnitName = "bag", FactorToBase = 50 } }
    };

    [Fact]
    public void Selling_by_the_bag_keeps_the_price_exact_and_snapshots_the_factor()
    {
        var line = InvoiceLine.Create(Cement(), "bag", 2, 700);

        Assert.Equal(1400, line.LineTotal);
        Assert.Equal(100, line.BaseQuantity);
        Assert.Equal(50, line.FactorToBase);
        Assert.Equal("bag", line.UnitName);
    }

    [Fact]
    public void A_third_of_a_birr_per_unit_still_totals_exactly_1000()
    {
        // The old model stored 333.33 per base unit: 3 x 333.33 = 999.99, one cent lost.
        // Storing 4 decimals and rounding the line total once gives exactly 1000.00.
        var line = InvoiceLine.Create(Cement(), "kg", 3, 333.3333m);

        Assert.Equal(1000.00m, line.LineTotal);
        Assert.Equal(333.3333m, line.UnitPrice);
    }

    [Fact]
    public void Rounding_is_half_away_from_zero()
    {
        Assert.Equal(2.35m, InvoiceLine.Create(Cement(), "kg", 1, 2.345m).LineTotal);
        Assert.Equal(0.13m, InvoiceLine.Create(Cement(), "kg", 1, 0.125m).LineTotal);
    }

    [Fact]
    public void Invoice_total_is_the_sum_of_stored_line_totals()
    {
        var invoice = new Invoice
        {
            Lines =
            {
                InvoiceLine.Create(Cement(), "bag", 1, 700.00m),
                InvoiceLine.Create(Cement(), "kg", 3, 14.10m)
            }
        };

        Assert.Equal(742.30m, invoice.Total);
    }

    [Fact]
    public void Base_quantity_is_rounded_to_the_stored_scale()
    {
        var item = new Item
        {
            Name = "Tiles", BaseUnit = "m2",
            Conversions = { new UnitConversion { UnitName = "box", FactorToBase = 1.234567m } }
        };

        var line = InvoiceLine.Create(item, "box", 3, 100);

        Assert.Equal(3.704m, line.BaseQuantity);
        Assert.Equal(1.234567m, line.FactorToBase);
    }

    [Fact]
    public void Zero_quantity_is_rejected() =>
        Assert.Throws<ArgumentException>(() => InvoiceLine.Create(Cement(), "bag", 0, 700));

    [Fact]
    public void Negative_price_is_rejected() =>
        Assert.Throws<ArgumentException>(() => InvoiceLine.Create(Cement(), "bag", 1, -1));

    [Fact]
    public void Unknown_selling_unit_is_rejected() =>
        Assert.Throws<InvalidOperationException>(() => InvoiceLine.Create(Cement(), "box", 1, 700));
}

public class InvoiceNumberingTests
{
    [Fact]
    public void Number_has_year_and_padded_sequence() =>
        Assert.Equal("INV-2026-00042", InvoiceNumbering.Format(42, new DateTime(2026, 10, 22)));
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

    [Fact] public void At_or_below_the_reorder_level_is_low_stock()
    {
        Assert.True(StockCalculator.IsLowStock(10, 10));
        Assert.True(StockCalculator.IsLowStock(9.999m, 10));
    }

    [Fact] public void Above_the_reorder_level_is_not_low_stock() =>
        Assert.False(StockCalculator.IsLowStock(10.001m, 10));

    [Fact] public void A_zero_reorder_level_means_no_warning_configured() =>
        Assert.False(StockCalculator.IsLowStock(0, 0));

    [Fact]
    public void Void_reversal_restores_stock_and_is_not_an_adjustment()
    {
        var itemId = Guid.NewGuid();
        var invoiceId = Guid.NewGuid();
        var sale = StockMovement.Sell(itemId, 10, null, invoiceId);
        var reversal = StockMovement.VoidReversal(
            itemId, 10, invoiceId, "Voided invoice INV-001", null);

        Assert.Equal(MovementType.VoidReversal, reversal.Type);
        Assert.Equal(4, (int)MovementType.VoidReversal);
        Assert.Equal(invoiceId, reversal.InvoiceId);
        Assert.Equal(0, StockCalculator.Balances(new[] { sale, reversal })[itemId]);
    }
}

public class CreditAgingTests
{
    private static readonly DateTime AsOf = new(2026, 10, 22);

    private static Invoice Inv(int daysAgo, decimal total, InvoiceType type = InvoiceType.Credit) => new()
    {
        IssuedAt = AsOf.AddDays(-daysAgo), Type = type,
        Lines = { new InvoiceLine { ItemId = Guid.NewGuid(), UnitName = "pcs", Quantity = 1, UnitPrice = total, LineTotal = total } }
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

    [Fact]
    public void Payments_beyond_every_invoice_are_reported_as_customer_credit()
    {
        var r = CreditAging.Calculate(new[] { Inv(10, 400) },
            new[] { new Payment { Amount = 550 } }, AsOf);

        Assert.Equal(0, r.Total);
        Assert.Equal(0, r.Overdue);
        Assert.Equal(150, r.CustomerCredit);
    }

    [Fact]
    public void Across_customers_a_prepayment_does_not_hide_another_customers_debt()
    {
        var alice = Guid.NewGuid();
        var bob = Guid.NewGuid();

        var aliceInvoice = Inv(10, 1000);
        aliceInvoice.CustomerId = alice;
        var bobInvoice = Inv(40, 500);
        bobInvoice.CustomerId = bob;

        var r = CreditAging.CalculateAcrossCustomers(
            new[] { aliceInvoice, bobInvoice },
            new[] { new Payment { CustomerId = alice, Amount = 1500 } },
            AsOf);

        // Alice overpaid by 500, but Bob still owes his overdue 500.
        Assert.Equal(0, r.Days0To30);
        Assert.Equal(500, r.Days31To60);
        Assert.Equal(500, r.Total);
        Assert.Equal(500, r.CustomerCredit);
    }

    [Fact]
    public void Aging_buckets_count_local_calendar_days()
    {
        // 2026-09-21 22:00 UTC is 2026-09-22 01:00 in Addis. As of 2026-10-22 the
        // invoice is 30 local days old (0-30) but 31 UTC days old (31-60).
        var invoice = Inv(0, 1000);
        invoice.IssuedAt = new DateTime(2026, 9, 21, 22, 0, 0, DateTimeKind.Utc);

        var local = CreditAging.Calculate(new[] { invoice }, Array.Empty<Payment>(), AsOf,
            utc => utc.AddHours(3));
        var utc = CreditAging.Calculate(new[] { invoice }, Array.Empty<Payment>(), AsOf);

        Assert.Equal(1000, local.Days0To30);
        Assert.Equal(0, local.Days31To60);

        Assert.Equal(0, utc.Days0To30);
        Assert.Equal(1000, utc.Days31To60);
    }
}

public class DailySummaryTests
{
    [Fact]
    public void Summarises_sales_collections_and_adjustments()
    {
        var cash = new Invoice { Type = InvoiceType.Cash, Lines = { new InvoiceLine { UnitName = "pcs", Quantity = 1, UnitPrice = 999, LineTotal = 999 } } };
        var credit = new Invoice { Type = InvoiceType.Credit, Lines = { new InvoiceLine { UnitName = "pcs", Quantity = 2, UnitPrice = 900, LineTotal = 1800 } } };
        var movements = new[] { StockMovement.Adjust(Guid.NewGuid(), -5, "damaged", null) };

        var s = DailySummaryBuilder.Build(new DateOnly(2026, 10, 22), new[] { cash, credit },
            new[] { new Payment { Amount = 1200 } }, movements, 2, new AgingReport(600, 0, 0, 0));

        Assert.Equal(999, s.CashSales);
        Assert.Equal(1800, s.CreditSales);
        Assert.Equal(1200, s.Collections);
        Assert.Equal(1, s.AdjustmentCount);
        Assert.Contains("daily summary 2026-10-22", DailySummaryBuilder.ToMessage(s, "Demo"));
    }

    [Fact]
    public void Voids_are_separate_from_sales_and_collections_and_are_netted_out()
    {
        var sale = new Invoice
        {
            Type = InvoiceType.Cash,
            Lines = { new InvoiceLine { UnitName = "pcs", Quantity = 1, UnitPrice = 100, LineTotal = 100 } }
        };
        var adjustment = StockMovement.Adjust(Guid.NewGuid(), -1, "damage", null);
        var reversal = StockMovement.VoidReversal(
            Guid.NewGuid(), 1, Guid.NewGuid(), "Voided invoice", null);

        var s = DailySummaryBuilder.Build(
            new DateOnly(2026, 10, 22),
            new[] { sale },
            new[] { new Payment { Amount = 80 } },
            new[] { adjustment, reversal },
            lowStockCount: 0,
            new AgingReport(0, 0, 0, 0),
            invoiceVoids: 40,
            paymentVoids: 25);

        Assert.Equal(100, s.TotalSales);
        Assert.Equal(40, s.Voids);
        Assert.Equal(60, s.NetSales);
        Assert.Equal(80, s.Collections);
        Assert.Equal(25, s.PaymentVoids);
        Assert.Equal(55, s.NetCollections);
        Assert.Equal(1, s.AdjustmentCount);
    }
}
