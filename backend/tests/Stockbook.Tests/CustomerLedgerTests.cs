using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;

namespace Stockbook.Tests;

public class CustomerLedgerTests
{
    private static readonly DateTime AsOf = new(2026, 10, 22);

    private static Invoice Invoice(int daysAgo, decimal total, InvoiceType type = InvoiceType.Credit) => new()
    {
        IssuedAt = AsOf.AddDays(-daysAgo),
        Type = type,
        Number = $"INV-{Math.Abs(daysAgo):000}",
        Lines =
        {
            new InvoiceLine
            {
                ItemId = Guid.NewGuid(), UnitName = "pcs", Quantity = 1,
                UnitPrice = total, LineTotal = total
            }
        }
    };

    private static Payment Payment(int daysAgo, decimal amount, string? reference = null) => new()
    {
        ReceivedAt = AsOf.AddDays(-daysAgo),
        Amount = amount,
        Method = PaymentMethod.Cash,
        Reference = reference
    };

    [Fact]
    public void Running_balance_goes_negative_but_the_owed_balance_is_floored_at_zero()
    {
        var report = CustomerLedger.Build(
            new[] { Invoice(40, 1000), Invoice(10, 500) },
            new[] { Payment(30, 200, "CASH-1"), Payment(1, 1500, "BANK-9") },
            AsOf);

        Assert.Equal(new[] { 1000m, 800m, 1300m, -200m },
            report.Entries.Select(e => e.Balance).ToArray());
        Assert.Equal(-200m, report.SignedBalance);
        Assert.Equal(0m, report.Balance);
        Assert.Equal(200m, report.CustomerCredit);

        // Both invoices are covered, so nothing is still aged and nothing is overdue.
        Assert.Equal(0m, report.Aging.Total);
        Assert.Equal(200m, report.Aging.CustomerCredit);
    }

    [Fact]
    public void Cash_invoices_are_listed_but_do_not_move_the_credit_balance()
    {
        var report = CustomerLedger.Build(
            new[] { Invoice(5, 999, InvoiceType.Cash), Invoice(3, 500) },
            new[] { Payment(1, 500) },
            AsOf);

        Assert.Equal(3, report.Entries.Count);
        Assert.False(report.Entries[0].AffectsBalance);
        Assert.Equal(999m, report.Entries[0].Amount);
        Assert.Equal(0m, report.Entries[0].Balance);   // cash sale: balance untouched
        Assert.Equal(500m, report.Entries[1].Balance);
        Assert.Equal(0m, report.Balance);
        Assert.Equal(0m, report.CustomerCredit);
    }

    [Fact]
    public void A_payment_that_exactly_clears_the_account_leaves_no_credit()
    {
        var report = CustomerLedger.Build(
            new[] { Invoice(10, 1000) }, new[] { Payment(2, 1000) }, AsOf);

        Assert.Equal(0m, report.Balance);
        Assert.Equal(0m, report.CustomerCredit);
        Assert.Equal(0m, report.Aging.Total);
        Assert.Equal(0m, report.Aging.CustomerCredit);
    }

    [Fact]
    public void Prepayment_with_no_invoice_is_credit_not_a_zero_balance()
    {
        var report = CustomerLedger.Build(
            Array.Empty<Invoice>(), new[] { Payment(2, 300) }, AsOf);

        Assert.Equal(-300m, report.SignedBalance);
        Assert.Equal(0m, report.Balance);
        Assert.Equal(300m, report.CustomerCredit);
        Assert.Empty(report.Entries.Where(e => e.Type != LedgerEntryType.Payment));
    }

    [Fact]
    public void Aging_uses_the_stored_line_total_not_price_times_quantity()
    {
        // 3 x 333.3333 would be 999.9999 in the old model. The stored line total is 1000.00.
        var invoice = new Invoice
        {
            IssuedAt = AsOf.AddDays(-5),
            Type = InvoiceType.Credit,
            Number = "INV-001",
            Lines =
            {
                new InvoiceLine
                {
                    ItemId = Guid.NewGuid(), UnitName = "kg", Quantity = 3,
                    UnitPrice = 333.3333m, LineTotal = 1000.00m
                }
            }
        };

        var report = CustomerLedger.Build(new[] { invoice }, Array.Empty<Payment>(), AsOf);

        Assert.Equal(1000.00m, report.Aging.Days0To30);
        Assert.Equal(1000.00m, report.Aging.Total);
        Assert.Equal(1000.00m, report.Balance);
    }

    [Fact]
    public void Voided_rows_are_listed_with_their_reason_but_do_not_move_balance_or_aging()
    {
        var voidedInvoice = Invoice(5, 900);
        voidedInvoice.VoidedAt = AsOf;
        voidedInvoice.VoidReason = "Customer returned the goods";

        var payment = Payment(1, 100, "CASH-VOID");
        payment.VoidedAt = AsOf;
        payment.VoidReason = "Cheque bounced";

        var report = CustomerLedger.Build(
            new[] { voidedInvoice, Invoice(2, 500) },
            new[] { payment },
            AsOf);

        Assert.Equal(3, report.Entries.Count);

        var invoiceEntry = report.Entries[0];
        Assert.True(invoiceEntry.Voided);
        Assert.False(invoiceEntry.AffectsBalance);
        Assert.Equal("Customer returned the goods", invoiceEntry.VoidReason);
        Assert.Equal(0m, invoiceEntry.Balance);

        var paymentEntry = report.Entries[2];
        Assert.True(paymentEntry.Voided);
        Assert.False(paymentEntry.AffectsBalance);
        Assert.Equal("Cheque bounced", paymentEntry.VoidReason);
        Assert.Equal(-100m, paymentEntry.Amount);
        Assert.Equal(500m, paymentEntry.Balance);

        Assert.Equal(500m, report.Balance);
        Assert.Equal(0m, report.CustomerCredit);
        Assert.Equal(500m, report.Aging.Total);
    }

    [Fact]
    public void Transactions_after_the_as_of_date_are_excluded_from_balance_and_aging()
    {
        var report = CustomerLedger.Build(
            new[] { Invoice(5, 500), Invoice(-2, 900) },   // second one is in the future
            new[] { Payment(1, 100), Payment(-1, 400) },
            AsOf);

        Assert.Equal(400m, report.Balance);            // 500 - 100, future rows ignored
        Assert.Equal(400m, report.Aging.Total);
        Assert.DoesNotContain(report.Entries, e => e.Reference == "INV-002");
    }
}
