using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Application.Reports;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/reports")]
public class ReportsController : ControllerBase
{
    private readonly AppDbContext _db;
    public ReportsController(AppDbContext db) => _db = db;

    /// <summary>
    /// One business day in Addis Ababa time (UTC+3), not UTC. <paramref name="date"/> is
    /// optional and defaults to today's Ethiopian date. Returns sales, collections,
    /// receivables (total owed and 31+ days overdue), low-stock items and the day's
    /// stock adjustments with their reasons.
    /// </summary>
    [HttpGet("daily-summary")]
    public async Task<IActionResult> DailySummary([FromQuery] DateOnly? date, CancellationToken ct)
    {
        var reportDate = date ?? BusinessTime.Today(DateTime.UtcNow);
        var (startUtc, endUtc) = BusinessTime.DayRangeUtc(reportDate);

        // Load once up to the end of the report day and slice the day in memory. That keeps
        // the day's sales and the receivables snapshot based on the same rows, and it lets a
        // past report reconstruct the shelves as they were then.
        var invoicesToDate = await _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)          // Invoice.Total lives on the owned line rows
            .Where(i => i.IssuedAt < endUtc)
            .ToListAsync(ct);

        var paymentsToDate = await _db.Payments.AsNoTracking()
            .Where(p => p.ReceivedAt < endUtc)
            .ToListAsync(ct);

        var dayInvoices = invoicesToDate.Where(i => i.IssuedAt >= startUtc).ToList();
        var dayPayments = paymentsToDate.Where(p => p.ReceivedAt >= startUtc).ToList();

        var adjustments = await _db.StockMovements.AsNoTracking()
            .Where(m => m.Type == MovementType.Adjusted
                        && m.OccurredAt >= startUtc && m.OccurredAt < endUtc)
            .OrderBy(m => m.OccurredAt)
            .ToListAsync(ct);

        var items = await _db.Items.AsNoTracking().ToDictionaryAsync(i => i.Id, ct);

        var balances = await _db.StockMovements.AsNoTracking()
            .Where(m => m.OccurredAt < endUtc)
            .GroupBy(m => m.ItemId)
            .Select(g => new { ItemId = g.Key, Balance = g.Sum(m => m.Quantity) })
            .ToDictionaryAsync(x => x.ItemId, x => x.Balance, ct);

        var lowStock = items.Values
            .Select(i =>
            {
                balances.TryGetValue(i.Id, out var balance);
                return new { Item = i, Balance = balance };
            })
            .Where(x => StockCalculator.IsLowStock(x.Balance, x.Item.ReorderLevel))
            .OrderBy(x => x.Item.Name)
            .Select(x => new
            {
                itemId = x.Item.Id,
                name = x.Item.Name,
                baseUnit = x.Item.BaseUnit,
                balance = x.Balance,
                reorderLevel = x.Item.ReorderLevel
            })
            .ToList();

        // Per customer, and in local dates: one customer's prepayment must not hide another's
        // overdue invoice, and an invoice issued at 23:30 UTC is already tomorrow in Addis.
        var aging = CreditAging.CalculateAcrossCustomers(
            invoicesToDate, paymentsToDate,
            reportDate.ToDateTime(TimeOnly.MinValue), BusinessTime.ToLocal);

        // The existing pure builder owns cash/credit split, collections and the text report.
        var summary = DailySummaryBuilder.Build(
            reportDate, dayInvoices, dayPayments, adjustments, lowStock.Count, aging);

        return Ok(new
        {
            date = reportDate.ToString("yyyy-MM-dd"),
            timeZone = BusinessTime.TimeZoneId,
            dayStartUtc = startUtc,
            dayEndUtc = endUtc,
            cashSales = summary.CashSales,
            creditSales = summary.CreditSales,
            totalSales = summary.TotalSales,
            collections = summary.Collections,
            totalOwed = summary.Receivables.Total,
            overdue = summary.Receivables.Overdue,
            customerCredit = summary.Receivables.CustomerCredit,
            aging = new
            {
                days0To30 = summary.Receivables.Days0To30,
                days31To60 = summary.Receivables.Days31To60,
                days61To90 = summary.Receivables.Days61To90,
                over90 = summary.Receivables.Over90
            },
            lowStock,
            adjustments = adjustments.Select(m =>
            {
                items.TryGetValue(m.ItemId, out var item);
                return new
                {
                    m.Id,
                    m.ItemId,
                    itemName = item?.Name,
                    unit = item?.BaseUnit,
                    quantity = m.Quantity,
                    m.Reason,
                    occurredAt = m.OccurredAt
                };
            })
        });
    }
}
