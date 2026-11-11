using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Application.Reports;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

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
    [Authorize(Roles = Roles.OwnerAccountant)]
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

        // Past days must not change when something is voided later. The receivables snapshot
        // therefore includes rows that were still alive at the end of the report day; a void
        // is shown separately on the day it happened.
        var openInvoicesAsOf = invoicesToDate
            .Where(i => i.VoidedAt is null || i.VoidedAt >= endUtc)
            .ToList();
        var openPaymentsAsOf = paymentsToDate
            .Where(p => p.VoidedAt is null || p.VoidedAt >= endUtc)
            .ToList();

        var dayInvoices = invoicesToDate.Where(i => i.IssuedAt >= startUtc).ToList();
        var dayPayments = paymentsToDate.Where(p => p.ReceivedAt >= startUtc).ToList();

        var invoicesVoidedToday = await _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)
            .Where(i => i.VoidedAt >= startUtc && i.VoidedAt < endUtc)
            .ToListAsync(ct);

        var paymentVoids = await _db.Payments.AsNoTracking()
            .Where(p => p.VoidedAt >= startUtc && p.VoidedAt < endUtc)
            .SumAsync(p => (decimal?)p.Amount, ct) ?? 0;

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
            openInvoicesAsOf, openPaymentsAsOf,
            reportDate.ToDateTime(TimeOnly.MinValue), BusinessTime.ToLocal);

        // The existing pure builder owns cash/credit split, collections and the text report.
        var summary = DailySummaryBuilder.Build(
            reportDate, dayInvoices, dayPayments, adjustments, lowStock.Count, aging,
            invoicesVoidedToday.Sum(i => i.Total), paymentVoids);

        return Ok(new
        {
            date = reportDate.ToString("yyyy-MM-dd"),
            timeZone = BusinessTime.TimeZoneId,
            dayStartUtc = startUtc,
            dayEndUtc = endUtc,
            cashSales = summary.CashSales,
            creditSales = summary.CreditSales,
            totalSales = summary.TotalSales,
            voids = summary.Voids,
            netSales = summary.NetSales,
            collections = summary.Collections,
            collectionsByMethod = dayPayments
                .GroupBy(p => p.Method)
                .OrderBy(g => g.Key)
                .Select(g => new
                {
                    method = g.Key.ToString(),
                    amount = g.Sum(p => p.Amount)
                })
                .ToList(),
            paymentVoids = summary.PaymentVoids,
            netCollections = summary.NetCollections,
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

    /// <summary>
    /// Gross profit for a range of Addis business days. Issued sales belong to their issue
    /// day even if voided later; a void is a negative event on the day it was voided.
    /// Period rows and product rows both reconcile to the summary's net gross profit.
    /// </summary>
    [HttpGet("profit")]
    [Authorize(Roles = Roles.ProfitRoles)]
    public async Task<IActionResult> Profit(
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        [FromQuery] string? groupBy,
        [FromQuery] string? itemIds,
        CancellationToken ct)
    {
        if (from is null)
            return ApiErrorResults.BadRequest(
                "validation_error", "'from' is required.", "from");
        if (to is null)
            return ApiErrorResults.BadRequest(
                "validation_error", "'to' is required.", "to");
        if (from > to)
            return ApiErrorResults.BadRequest(
                "validation_error", "'from' cannot be after 'to'.", "from");
        if (to.Value.DayNumber - from.Value.DayNumber + 1 > 366)
            return ApiErrorResults.BadRequest(
                "validation_error", "The profit range cannot exceed 366 days.", "to");

        var grouping = string.IsNullOrWhiteSpace(groupBy)
            ? "day"
            : groupBy.Trim().ToLowerInvariant();
        if (grouping is not ("day" or "week" or "month"))
            return ApiErrorResults.BadRequest(
                "unknown_group_by",
                $"Unknown groupBy '{groupBy}'. Use day, week or month.",
                "groupBy");

        HashSet<Guid>? filterIds;
        try
        {
            filterIds = ParseItemIds(itemIds);
        }
        catch (FormatException)
        {
            return ApiErrorResults.BadRequest(
                "validation_error",
                "itemIds must be a comma-separated list of item ids.",
                "itemIds");
        }

        var startUtc = BusinessTime.DayRangeUtc(from.Value).StartUtc;
        var endUtc = BusinessTime.DayRangeUtc(to.Value).EndUtc;

        // Load an invoice when it was ISSUED in the range (its sale belongs here even if
        // voided later) or when it was VOIDED in the range (the negative belongs here).
        var invoices = await _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)
            .Where(i =>
                (i.IssuedAt >= startUtc && i.IssuedAt < endUtc)
                || (i.VoidedAt >= startUtc && i.VoidedAt < endUtc))
            .ToListAsync(ct);

        var lineItemIds = invoices
            .SelectMany(i => i.Lines)
            .Select(l => l.ItemId)
            .Distinct()
            .ToList();
        var items = await _db.Items.AsNoTracking()
            .Where(i => lineItemIds.Contains(i.Id))
            .ToDictionaryAsync(i => i.Id, ct);

        var events = new List<ProfitLineEvent>();
        foreach (var invoice in invoices)
        {
            var issuedInRange = invoice.IssuedAt >= startUtc && invoice.IssuedAt < endUtc;
            var voidedInRange = invoice.VoidedAt is { } voidedAt
                                && voidedAt >= startUtc && voidedAt < endUtc;

            foreach (var line in invoice.Lines)
            {
                if (filterIds is not null && !filterIds.Contains(line.ItemId))
                    continue;

                items.TryGetValue(line.ItemId, out var item);
                var name = item?.Name ?? "";
                var baseUnit = item?.BaseUnit ?? "";

                if (issuedInRange)
                {
                    events.Add(new ProfitLineEvent(
                        BusinessTime.LocalDate(invoice.IssuedAt),
                        ProfitEventKind.Sale,
                        line.ItemId, name, baseUnit,
                        line.BaseQuantity, line.LineTotal, line.LineCost));
                }

                if (voidedInRange)
                {
                    events.Add(new ProfitLineEvent(
                        BusinessTime.LocalDate(invoice.VoidedAt!.Value),
                        ProfitEventKind.Void,
                        line.ItemId, name, baseUnit,
                        line.BaseQuantity, line.LineTotal, line.LineCost));
                }
            }
        }

        // Money received in the same Addis range. Voided payments are not money in hand.
        var collections = await _db.Payments.AsNoTracking()
            .Where(p => p.ReceivedAt >= startUtc && p.ReceivedAt < endUtc
                        && p.VoidedAt == null)
            .GroupBy(p => p.Method)
            .Select(g => new { Method = g.Key, Amount = g.Sum(p => p.Amount) })
            .ToListAsync(ct);

        var report = ProfitReportBuilder.Build(
            from.Value,
            to.Value,
            grouping,
            events,
            collections.Select(c => new ProfitCollection(c.Method.ToString(), c.Amount)));

        return Ok(report);
    }

    private static HashSet<Guid>? ParseItemIds(string? itemIds)
    {
        if (string.IsNullOrWhiteSpace(itemIds)) return null;

        var result = new HashSet<Guid>();
        foreach (var part in itemIds.Split(
                     ',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (!Guid.TryParse(part, out var id))
                throw new FormatException();
            result.Add(id);
        }

        return result.Count == 0 ? null : result;
    }
}
