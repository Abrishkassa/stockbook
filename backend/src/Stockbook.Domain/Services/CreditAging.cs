using Stockbook.Domain.Entities;

namespace Stockbook.Domain.Services;

public record AgingReport(decimal Days0To30, decimal Days31To60, decimal Days61To90, decimal Over90)
{
    /// <summary>
    /// Money the customer has paid beyond every credit invoice. It is not a receivable,
    /// so it is kept out of the buckets and of <see cref="Total"/>; the customer ledger
    /// shows it as a negative balance instead of silently rounding it to zero.
    /// </summary>
    public decimal CustomerCredit { get; init; }

    public decimal Total => Days0To30 + Days31To60 + Days61To90 + Over90;
    public decimal Overdue => Days31To60 + Days61To90 + Over90;
}

public static class CreditAging
{
    /// <summary>
    /// Ages one customer's outstanding credit. Payments are applied to the oldest invoices first (FIFO);
    /// whatever remains on each invoice is bucketed by days since it was issued.
    /// </summary>
    public static AgingReport Calculate(IEnumerable<Invoice> creditInvoices, IEnumerable<Payment> payments, DateTime asOf)
    {
        var remainingPayment = payments.Sum(p => p.Amount);
        decimal b0 = 0, b1 = 0, b2 = 0, b3 = 0;

        foreach (var inv in creditInvoices.Where(i => i.Type == InvoiceType.Credit).OrderBy(i => i.IssuedAt))
        {
            var outstanding = inv.Total;
            var applied = Math.Min(outstanding, remainingPayment);
            remainingPayment -= applied;
            outstanding -= applied;
            if (outstanding <= 0) continue;

            var days = (asOf.Date - inv.IssuedAt.Date).Days;
            if (days <= 30) b0 += outstanding;
            else if (days <= 60) b1 += outstanding;
            else if (days <= 90) b2 += outstanding;
            else b3 += outstanding;
        }
        return new AgingReport(b0, b1, b2, b3) { CustomerCredit = remainingPayment };
    }
}
