using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Errors;
using Stockbook.Application.Abstractions;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record CreateInvoiceLineRequest(Guid ItemId, string Unit, decimal Quantity, decimal UnitPrice);

public record CreateInvoiceRequest(
    string Type,
    Guid? CustomerId,
    DateTime? IssuedAt,
    DateTime? DueDate,
    List<CreateInvoiceLineRequest>? Lines);

public record InvoiceWarning(
    string Code, Guid ItemId, string Name, decimal Requested, decimal Available, decimal ResultingBalance);

[Authorize]
[ApiController]
[Route("api/invoices")]
public class InvoicesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantProvider _tenant;

    public InvoicesController(AppDbContext db, ITenantProvider tenant)
    {
        _db = db;
        _tenant = tenant;
    }

    /// <summary>
    /// Creates a cash or credit invoice and one stock movement per line, atomically.
    /// Insufficient stock does NOT block the sale; it comes back as a warning.
    /// </summary>
    [HttpPost]
    public async Task<IActionResult> Create(CreateInvoiceRequest req, CancellationToken ct)
    {
        // ---- validation first: nothing has been written yet ----
        if (!Enum.TryParse<InvoiceType>(req.Type, ignoreCase: true, out var type))
            return ApiErrorResults.BadRequest(
                "unknown_invoice_type",
                $"Unknown invoice type '{req.Type}'. Use Cash or Credit.",
                "type");

        if (req.Lines is null || req.Lines.Count == 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "An invoice needs at least one line.", "lines");

        if (type == InvoiceType.Credit && req.CustomerId is null)
            return ApiErrorResults.BadRequest(
                "validation_error", "A credit invoice needs a customerId.", "customerId");

        // Every statement below runs inside this transaction. Anything that throws or
        // returns without CommitAsync leaves no invoice, no movements and no number use.
        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        if (req.CustomerId is not null)
        {
            // The query filter hides other tenants' customers, so a foreign id is "not found".
            var exists = await _db.Customers.AnyAsync(c => c.Id == req.CustomerId, ct);
            if (!exists)
                return ApiErrorResults.BadRequest(
                    "customer_not_found",
                    $"Customer '{req.CustomerId}' was not found for this business.",
                    "customerId");
        }

        var itemIds = req.Lines.Select(l => l.ItemId).Distinct().ToList();
        var items = await _db.Items.Where(i => itemIds.Contains(i.Id))
            .ToDictionaryAsync(i => i.Id, ct);

        var missing = itemIds.Where(id => !items.ContainsKey(id)).ToList();
        if (missing.Count > 0)
            return ApiErrorResults.BadRequest(
                "item_not_found",
                $"Unknown item(s) for this business: {string.Join(", ", missing)}.",
                "lines");

        List<InvoiceLine> lines;
        try
        {
            lines = req.Lines
                .Select(l => InvoiceLine.Create(items[l.ItemId], l.Unit, l.Quantity, l.UnitPrice))
                .ToList();
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
        {
            return ApiErrorResults.BadRequest("validation_error", ex.Message, "lines");
        }

        // ---- insufficient stock is a warning, not a blocker ----
        var onHand = await _db.StockMovements
            .Where(m => itemIds.Contains(m.ItemId))
            .GroupBy(m => m.ItemId)
            .Select(g => new { ItemId = g.Key, Balance = g.Sum(m => m.Quantity) })
            .ToDictionaryAsync(x => x.ItemId, x => x.Balance, ct);

        var warnings = new List<InvoiceWarning>();
        foreach (var group in lines.GroupBy(l => l.ItemId))
        {
            onHand.TryGetValue(group.Key, out var available);
            var requested = group.Sum(l => l.BaseQuantity);
            var resulting = available - requested;
            if (resulting < 0)
            {
                warnings.Add(new InvoiceWarning(
                    "insufficient_stock", group.Key, items[group.Key].Name,
                    requested, available, resulting));
            }
        }

        // ---- claim the invoice number (row lock serialises simultaneous requests) ----
        var businessId = _tenant.BusinessId;

        await _db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "InvoiceSequences" ("BusinessId", "LastNumber")
            VALUES ({businessId}, 0)
            ON CONFLICT ("BusinessId") DO NOTHING
            """, ct);

        await _db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "InvoiceSequences"
            SET "LastNumber" = "LastNumber" + 1
            WHERE "BusinessId" = {businessId}
            """, ct);

        var sequence = await _db.InvoiceSequences.AsNoTracking()
            .Where(x => x.BusinessId == businessId)
            .Select(x => x.LastNumber)
            .SingleAsync(ct);

        var issuedAt = Dates.AsUtc(req.IssuedAt ?? DateTime.UtcNow);

        var invoice = new Invoice
        {
            Number = InvoiceNumbering.Format(sequence, issuedAt),
            Type = type,
            CustomerId = req.CustomerId,
            IssuedAt = issuedAt,
            DueDate = req.DueDate is null ? null : Dates.AsUtc(req.DueDate.Value),
            Lines = lines
        };

        _db.Invoices.Add(invoice);
        foreach (var line in lines)
            _db.StockMovements.Add(StockMovement.Sell(line.ItemId, line.BaseQuantity, userId: null, invoice.Id));

        try
        {
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateException ex) when (DbErrors.IsUniqueViolation(ex))
        {
            // The number was taken by a manual insert. Fail loudly; the transaction rolls back.
            return ApiErrorResults.Conflict(
                "invoice_number_conflict",
                $"Invoice number '{invoice.Number}' already exists. Nothing was saved; please retry.");
        }

        return CreatedAtAction(nameof(GetById), new { id = invoice.Id }, new
        {
            invoice.Id,
            invoice.Number,
            type = invoice.Type.ToString(),
            invoice.Total,
            warnings
        });
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        // Owned lines are loaded with the invoice automatically.
        var invoice = await _db.Invoices.AsNoTracking().FirstOrDefaultAsync(i => i.Id == id, ct);
        if (invoice is null)
            return ApiErrorResults.NotFound("invoice_not_found", "Invoice not found.");

        return Ok(new
        {
            invoice.Id,
            invoice.Number,
            type = invoice.Type.ToString(),
            invoice.CustomerId,
            invoice.IssuedAt,
            invoice.DueDate,
            invoice.Total,
            lines = invoice.Lines.Select(l => new
            {
                l.ItemId, l.UnitName, l.Quantity, l.UnitPrice, l.FactorToBase, l.BaseQuantity, l.LineTotal
            })
        });
    }
}
