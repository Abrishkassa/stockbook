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
    AgingReport Receivables)
{
    public decimal TotalSales => CashSales + CreditSales;
}

public static class DailySummaryBuilder
{
    /// <param name="invoices">Invoices issued on the day.</param>
    /// <param name="payments">Payments received on the day.</param>
    /// <param name="movements">Stock movements recorded on the day.</param>
    /// <param name="lowStockCount">Items at or below their reorder level.</param>
    /// <param name="receivables">Aging across all customers as of the day.</param>
    public static DailySummary Build(
        DateOnly date,
        IEnumerable<Invoice> invoices,
        IEnumerable<Payment> payments,
        IEnumerable<StockMovement> movements,
        int lowStockCount,
        AgingReport receivables)
    {
        var inv = invoices.ToList();
        return new DailySummary(
            date,
            CashSales: inv.Where(i => i.Type == InvoiceType.Cash).Sum(i => i.Total),
            CreditSales: inv.Where(i => i.Type == InvoiceType.Credit).Sum(i => i.Total),
            Collections: payments.Sum(p => p.Amount),
            AdjustmentCount: movements.Count(m => m.Type == MovementType.Adjusted),
            LowStockCount: lowStockCount,
            Receivables: receivables);
    }

    /// <summary>Plain-text message suitable for Telegram or SMS.</summary>
    public static string ToMessage(DailySummary s, string businessName)
    {
        var c = CultureInfo.InvariantCulture;
        var sb = new StringBuilder();
        sb.AppendLine($"{businessName} - daily summary {s.Date:yyyy-MM-dd}");
        sb.AppendLine($"Sales: {s.TotalSales.ToString("N2", c)} ETB (cash {s.CashSales.ToString("N2", c)}, credit {s.CreditSales.ToString("N2", c)})");
        sb.AppendLine($"Collected: {s.Collections.ToString("N2", c)} ETB");
        sb.AppendLine($"Owed to you: {s.Receivables.Total.ToString("N2", c)} ETB, of which overdue (30+ days): {s.Receivables.Overdue.ToString("N2", c)} ETB");
        sb.AppendLine($"Low stock items: {s.LowStockCount}");
        if (s.AdjustmentCount > 0)
            sb.AppendLine($"Stock adjustments today: {s.AdjustmentCount} - please review.");
        return sb.ToString().TrimEnd();
    }
}
