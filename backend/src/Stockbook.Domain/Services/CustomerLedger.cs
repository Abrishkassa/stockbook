using Stockbook.Domain.Entities;

namespace Stockbook.Domain.Services;

public enum LedgerEntryType
{
    CashInvoice = 1,
    CreditInvoice = 2,
    Payment = 3
}

/// <summary>
/// One line of a customer statement. <see cref="Amount"/> is signed the way the owner
/// thinks about the account: an invoice increases what the customer owes (+), a payment
/// decreases it (-). <see cref="Balance"/> is the running total after this line.
/// </summary>
public record LedgerEntry(
    DateTime Date,
    LedgerEntryType Type,
    string Reference,
    decimal Amount,
    decimal Balance,
    bool Voided = false,
    string? VoidReason = null)
{
    /// <summary>
    /// Cash invoices are listed so the statement is complete, but they were paid on the
    /// spot and therefore do not move the credit balance. Voided rows stay visible for
    /// audit but are excluded from the running balance in the same way.
    /// </summary>
    public bool AffectsBalance => Type != LedgerEntryType.CashInvoice && !Voided;
}

public record CustomerLedgerReport(IReadOnlyList<LedgerEntry> Entries, AgingReport Aging)
{
    /// <summary>
    /// The signed closing balance of the statement. Negative means the customer has prepaid;
    /// the API exposes it through <see cref="CustomerCredit"/> instead of a negative balance.
    /// </summary>
    public decimal SignedBalance => Entries.Count == 0 ? 0 : Entries[^1].Balance;

    /// <summary>What the customer still owes. Floored at zero when they have credit.</summary>
    public decimal Balance => Math.Max(0, SignedBalance);

    /// <summary>The part of a prepayment that no invoice has consumed yet. Never negative.</summary>
    public decimal CustomerCredit => Math.Max(0, -SignedBalance);
}

public static class CustomerLedger
{
    /// <summary>
    /// Merges one customer's credit invoices and payments into a dated statement with a
    /// running balance, and ages whatever is still unpaid as of <paramref name="asOf"/>.
    /// Past-due amounts come from <see cref="CreditAging"/>, so the two endpoints cannot
    /// disagree about how much is owed.
    /// </summary>
    public static CustomerLedgerReport Build(
        IEnumerable<Invoice> invoices,
        IEnumerable<Payment> payments,
        DateTime asOf,
        Func<DateTime, DateTime>? toLocalDate = null)
    {
        // Keep the same "no offset means UTC" rule as the API. Using ToUniversalTime on an
        // unspecified DateTime would shift it by the server's local offset and quietly
        // drop same-day entries from the statement.
        var asOfUtc = asOf.Kind switch
        {
            DateTimeKind.Utc => asOf,
            DateTimeKind.Local => asOf.ToUniversalTime(),
            _ => DateTime.SpecifyKind(asOf, DateTimeKind.Utc)
        };

        // A statement "as of" a date must not include later transactions, otherwise the
        // closing balance and the aging buckets would be describing two different moments.
        var invoiceList = invoices
            .Where(i => i.IssuedAt <= asOfUtc)
            .OrderBy(i => i.IssuedAt)
            .ToList();

        var paymentList = payments
            .Where(p => p.ReceivedAt <= asOfUtc)
            .OrderBy(p => p.ReceivedAt)
            .ToList();

        // Invoices sort before a payment made at the same instant so a payment is shown
        // against the invoice it is clearing, not before it.
        var rows = invoiceList
            .Select(i => new
            {
                Date = i.IssuedAt,
                Sort = 0,
                Type = i.Type == InvoiceType.Cash ? LedgerEntryType.CashInvoice : LedgerEntryType.CreditInvoice,
                Reference = i.Number,
                Amount = i.Total,
                AffectsBalance = i.Type == InvoiceType.Credit && !i.IsVoided,
                Voided = i.IsVoided,
                VoidReason = i.VoidReason
            })
            .Concat(paymentList.Select(p => new
            {
                Date = p.ReceivedAt,
                Sort = 1,
                Type = LedgerEntryType.Payment,
                Reference = p.Reference ?? p.Method.ToString(),
                Amount = p.Amount,
                AffectsBalance = !p.IsVoided,
                Voided = p.IsVoided,
                VoidReason = p.VoidReason
            }))
            .OrderBy(r => r.Date)
            .ThenBy(r => r.Sort);

        var balance = 0m;
        var entries = new List<LedgerEntry>();
        foreach (var row in rows)
        {
            // Payments are credits, so they are stored in the running balance as negative.
            if (row.AffectsBalance)
                balance += row.Type == LedgerEntryType.Payment ? -row.Amount : row.Amount;

            entries.Add(new LedgerEntry(
                row.Date,
                row.Type,
                row.Reference,
                row.Type == LedgerEntryType.Payment ? -row.Amount : row.Amount,
                balance,
                row.Voided,
                row.VoidReason));
        }

        // The aging buckets are counted in business-local calendar days. When a converter
        // is supplied, the "as of" date must be local too, not the UTC date. Voided rows
        // stay on the statement but never contribute to what is still owed.
        var agingAsOf = toLocalDate is null ? asOfUtc : toLocalDate(asOfUtc);
        var aging = CreditAging.Calculate(
            invoiceList.Where(i => !i.IsVoided),
            paymentList.Where(p => !p.IsVoided),
            agingAsOf,
            toLocalDate);
        return new CustomerLedgerReport(entries, aging);
    }
}
