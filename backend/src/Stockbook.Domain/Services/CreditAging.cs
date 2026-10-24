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
    /// <param name="toLocalDate">
    /// Optional converter from a stored UTC timestamp to the business's local time. Buckets are
    /// counted in local calendar days: an invoice issued at 23:30 UTC is already the next day in
    /// Addis Ababa, and treating it as the previous UTC day would age it one day early.
    /// </param>
    public static AgingReport Calculate(
        IEnumerable<Invoice> creditInvoices,
        IEnumerable<Payment> payments,
        DateTime asOf,
        Func<DateTime, DateTime>? toLocalDate = null)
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

            var issued = toLocalDate is null ? inv.IssuedAt : toLocalDate(inv.IssuedAt);
            var days = (asOf.Date - issued.Date).Days;
            if (days <= 30) b0 += outstanding;
            else if (days <= 60) b1 += outstanding;
            else if (days <= 90) b2 += outstanding;
            else b3 += outstanding;
        }
        return new AgingReport(b0, b1, b2, b3) { CustomerCredit = remainingPayment };
    }

    /// <summary>
    /// Ages the whole business by running <see cref="Calculate"/> per customer and adding the
    /// buckets. It must be per customer: a prepayment from one customer must never hide an
    /// older debt owed by another, which a single FIFO run over all payments would do.
    /// </summary>
    public static AgingReport CalculateAcrossCustomers(
        IEnumerable<Invoice> creditInvoices,
        IEnumerable<Payment> payments,
        DateTime asOf,
        Func<DateTime, DateTime>? toLocalDate = null)
    {
        var invoicesByCustomer = creditInvoices
            .Where(i => i.Type == InvoiceType.Credit)
            .GroupBy(i => i.CustomerId ?? Guid.Empty)
            .ToDictionary(g => g.Key, g => g.ToList());

        var paymentsByCustomer = payments.ToLookup(p => p.CustomerId);

        decimal b0 = 0, b1 = 0, b2 = 0, b3 = 0, customerCredit = 0;
        foreach (var (customerId, invoices) in invoicesByCustomer)
        {
            var report = Calculate(invoices, paymentsByCustomer[customerId], asOf, toLocalDate);
            b0 += report.Days0To30;
            b1 += report.Days31To60;
            b2 += report.Days61To90;
            b3 += report.Over90;
            customerCredit += report.CustomerCredit;
        }

        // A customer who has paid but has never been invoiced is pure credit.
        foreach (var group in paymentsByCustomer.Where(g => !invoicesByCustomer.ContainsKey(g.Key)))
            customerCredit += group.Sum(p => p.Amount);

        return new AgingReport(b0, b1, b2, b3) { CustomerCredit = customerCredit };
    }
}
