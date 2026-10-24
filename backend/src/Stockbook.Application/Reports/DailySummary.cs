using System.Globalization;
using System.Text;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;

namespace Stockbook.Application.Reports;

public record DailySummary(
    DateOnly Date,
    decimal CashSales,
    decimal CreditSales,
    decimal Collections,
    int AdjustmentCount,
    int LowStockCount,
    AgingReport Receivables,
    decimal Voids = 0,
    decimal PaymentVoids = 0)
{
    public decimal TotalSales => CashSales + CreditSales;

    /// <summary>Sales as issued that day, minus invoices voided that day.</summary>
    public decimal NetSales => TotalSales - Voids;

    /// <summary>Collections as received that day, minus payments voided that day.</summary>
    public decimal NetCollections => Collections - PaymentVoids;
}

public static class DailySummaryBuilder
{
    /// <param name="invoices">Invoices issued on the day.</param>
    /// <param name="payments">Payments received on the day.</param>
    /// <param name="movements">Stock movements recorded on the day.</param>
    /// <param name="lowStockCount">Items at or below their reorder level.</param>
    /// <param name="receivables">Aging across all customers as of the day.</param>
    /// <param name="invoiceVoids">Invoices voided on the day, whatever day they were issued.</param>
    /// <param name="paymentVoids">Payments voided on the day, whatever day they were received.</param>
    public static DailySummary Build(
        DateOnly date,
        IEnumerable<Invoice> invoices,
        IEnumerable<Payment> payments,
        IEnumerable<StockMovement> movements,
        int lowStockCount,
        AgingReport receivables,
        decimal invoiceVoids = 0,
        decimal paymentVoids = 0)
    {
        var inv = invoices.ToList();
        return new DailySummary(
            date,
            CashSales: inv.Where(i => i.Type == InvoiceType.Cash).Sum(i => i.Total),
            CreditSales: inv.Where(i => i.Type == InvoiceType.Credit).Sum(i => i.Total),
            Collections: payments.Sum(p => p.Amount),
            // VoidReversal is deliberately not an adjustment: it is not a loss to review.
            AdjustmentCount: movements.Count(m => m.Type == MovementType.Adjusted),
            LowStockCount: lowStockCount,
            Receivables: receivables,
            Voids: invoiceVoids,
            PaymentVoids: paymentVoids);
    }

    /// <summary>Plain-text message suitable for Telegram or SMS.</summary>
    public static string ToMessage(DailySummary s, string businessName)
    {
        var c = CultureInfo.InvariantCulture;
        var sb = new StringBuilder();
        sb.AppendLine($"{businessName} - daily summary {s.Date:yyyy-MM-dd}");
        sb.AppendLine($"Sales: {s.TotalSales.ToString("N2", c)} ETB (cash {s.CashSales.ToString("N2", c)}, credit {s.CreditSales.ToString("N2", c)})");
        if (s.Voids > 0)
            sb.AppendLine($"Voids: {s.Voids.ToString("N2", c)} ETB; net sales: {s.NetSales.ToString("N2", c)} ETB");
        sb.AppendLine($"Collected: {s.Collections.ToString("N2", c)} ETB");
        if (s.PaymentVoids > 0)
            sb.AppendLine($"Voided collections: {s.PaymentVoids.ToString("N2", c)} ETB; net collections: {s.NetCollections.ToString("N2", c)} ETB");
        sb.AppendLine($"Owed to you: {s.Receivables.Total.ToString("N2", c)} ETB, of which overdue (31+ days): {s.Receivables.Overdue.ToString("N2", c)} ETB");
        sb.AppendLine($"Low stock items: {s.LowStockCount}");
        if (s.AdjustmentCount > 0)
            sb.AppendLine($"Stock adjustments today: {s.AdjustmentCount} - please review.");
        return sb.ToString().TrimEnd();
    }
}
