using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Api.Idempotency;
using Stockbook.Application.Abstractions;
using Stockbook.Application.Reports;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record ReceiveStockRequest(
    Guid ItemId,
    decimal Quantity,
    string Unit,
    string? Note,
    string? SupplierName,
    string? DocumentRef,
    decimal? UnitCost);
public record AdjustStockRequest(Guid ItemId, decimal Quantity, string Unit, string Reason);

[ApiController]
[Route("api/stock")]
public class StockController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantProvider _tenant;
    private readonly IdempotencyService _idempotency;

    public StockController(
        AppDbContext db, ITenantProvider tenant, IdempotencyService idempotency)
    {
        _db = db;
        _tenant = tenant;
        _idempotency = idempotency;
    }

    /// <summary>
    /// Adds stock. An optional Idempotency-Key makes a retry return the original 204
    /// instead of moving stock twice. The key is scoped to this operation, so the same
    /// key on an adjustment is independent.
    /// </summary>
    [HttpPost("receive")]
    [Authorize(Roles = Roles.OwnerWarehouse)]
    public async Task<IActionResult> Receive(ReceiveStockRequest req, CancellationToken ct)
    {
        if (!IdempotencyService.TryReadKey(Request, out var idempotencyKey, out var keyError))
            return ApiErrorResults.BadRequest(
                "validation_error", keyError!, IdempotencyService.HeaderName);

        var requestHash = idempotencyKey is null ? null : IdempotencyService.HashRequest(req);
        if (idempotencyKey is not null)
        {
            var existing = await _idempotency.FindAsync(
                IdempotencyOperations.StockReceive, idempotencyKey, ct);
            if (existing is not null)
            {
                if (existing.RequestHash != requestHash)
                    return IdempotencyKeyReused();
                return Replay(existing);
            }
        }

        // Unit cost is a purchase price. Warehouse may receive stock but must not set cost.
        if (req.UnitCost is not null && !User.IsInRole(Roles.Owner))
            return ApiErrorResults.Forbidden(
                "forbidden", "Only an Owner can set a stock unit cost.");
        if (req.UnitCost is < 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "Unit cost cannot be negative.", "unitCost");

        var supplierName = string.IsNullOrWhiteSpace(req.SupplierName)
            ? null
            : req.SupplierName.Trim();
        var documentRef = string.IsNullOrWhiteSpace(req.DocumentRef)
            ? null
            : req.DocumentRef.Trim();
        if (supplierName is { Length: > 200 })
            return ApiErrorResults.BadRequest(
                "validation_error", "Supplier name cannot be longer than 200 characters.", "supplierName");
        if (documentRef is { Length: > 100 })
            return ApiErrorResults.BadRequest(
                "validation_error", "Delivery reference cannot be longer than 100 characters.", "documentRef");

        var item = await _db.Items.FirstOrDefaultAsync(i => i.Id == req.ItemId, ct);
        if (item is null)
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        StockMovement movement;
        try
        {
            var qty = item.ToBase(req.Quantity, req.Unit);
            movement = StockMovement.Receive(
                item.Id, qty, User.GetUserId(), req.Note,
                supplierName, documentRef, req.UnitCost);
        }
        catch (InvalidOperationException ex)
        {
            return ApiErrorResults.BadRequest("invalid_unit", ex.Message, "unit");
        }
        catch (ArgumentException ex)
        {
            return ApiErrorResults.BadRequest("validation_error", ex.Message, "quantity");
        }

        return await SaveMovementAsync(
            movement, IdempotencyOperations.StockReceive, idempotencyKey, requestHash, ct);
    }

    /// <summary>Signed: negative removes stock (damage, loss), positive adds (count correction). Reason is required.</summary>
    [HttpPost("adjust")]
    [Authorize(Roles = Roles.OwnerWarehouse)]
    public async Task<IActionResult> Adjust(AdjustStockRequest req, CancellationToken ct)
    {
        if (!IdempotencyService.TryReadKey(Request, out var idempotencyKey, out var keyError))
            return ApiErrorResults.BadRequest(
                "validation_error", keyError!, IdempotencyService.HeaderName);

        var requestHash = idempotencyKey is null ? null : IdempotencyService.HashRequest(req);
        if (idempotencyKey is not null)
        {
            var existing = await _idempotency.FindAsync(
                IdempotencyOperations.StockAdjust, idempotencyKey, ct);
            if (existing is not null)
            {
                if (existing.RequestHash != requestHash)
                    return IdempotencyKeyReused();
                return Replay(existing);
            }
        }

        if (string.IsNullOrWhiteSpace(req.Reason))
            return ApiErrorResults.BadRequest(
                "validation_error", "An adjustment needs a reason.", "reason");

        // The row lock serialises adjustments and sales of this item. Balance is read
        // only after the lock, so two removals cannot both spend the same stock.
        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        await _db.Database.ExecuteSqlInterpolatedAsync($"""
            SELECT "Id" FROM "Items"
            WHERE "BusinessId" = {_tenant.BusinessId} AND "Id" = {req.ItemId}
            FOR UPDATE
            """, ct);

        // A concurrent retry with the same key can finish while this request waits.
        if (idempotencyKey is not null)
        {
            var existing = await _idempotency.FindAsync(
                IdempotencyOperations.StockAdjust, idempotencyKey, ct);
            if (existing is not null)
            {
                if (existing.RequestHash != requestHash)
                    return IdempotencyKeyReused();
                return Replay(existing);
            }
        }

        var item = await _db.Items.FirstOrDefaultAsync(i => i.Id == req.ItemId, ct);
        if (item is null)
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        StockMovement movement;
        try
        {
            var qty = item.ToBase(req.Quantity, req.Unit);
            movement = StockMovement.Adjust(item.Id, qty, req.Reason, User.GetUserId());
        }
        catch (InvalidOperationException ex)
        {
            return ApiErrorResults.BadRequest("invalid_unit", ex.Message, "unit");
        }
        catch (ArgumentException ex)
        {
            return ApiErrorResults.BadRequest("validation_error", ex.Message, "quantity");
        }

        if (movement.Quantity < 0)
        {
            var available = await _db.StockMovements
                .Where(m => m.ItemId == item.Id)
                .SumAsync(m => m.Quantity, ct);

            if (available + movement.Quantity < 0)
            {
                return InsufficientStock.Result(
                    [new InsufficientStockDetail(
                        item.Id, item.Name, -movement.Quantity, available, item.BaseUnit)],
                    "That adjustment would put stock below zero.");
            }
        }

        return await SaveMovementAsync(
            movement, IdempotencyOperations.StockAdjust, idempotencyKey, requestHash, ct, tx);
    }

    /// <summary>
    /// The movement register for Owner, Warehouse and Accountant. Warehouse gets movement
    /// facts only; prices, unit costs and invoice/customer data are omitted entirely.
    /// </summary>
    [HttpGet("movements")]
    [Authorize(Roles = Roles.OwnerWarehouseAccountant)]
    public async Task<IActionResult> Movements(
        [FromQuery] Guid? itemId,
        [FromQuery] string? type,
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        [FromQuery] int? limit,
        CancellationToken ct)
    {
        if (from is not null && to is not null && from > to)
            return ApiErrorResults.BadRequest(
                "validation_error", "'from' cannot be after 'to'.", "from");

        var take = limit ?? 100;
        if (take is < 1 or > 500)
            return ApiErrorResults.BadRequest(
                "validation_error", "limit must be between 1 and 500.", "limit");

        MovementType? movementType = null;
        if (!string.IsNullOrWhiteSpace(type))
        {
            if (!Enum.TryParse<MovementType>(type, ignoreCase: true, out var parsed)
                || !Enum.IsDefined(parsed))
            {
                return ApiErrorResults.BadRequest(
                    "unknown_movement_type",
                    $"Unknown movement type '{type}'. Use Received, Sold, Adjusted or VoidReversal.",
                    "type");
            }
            movementType = parsed;
        }

        var query = _db.StockMovements.AsNoTracking().AsQueryable();
        if (itemId is not null)
            query = query.Where(m => m.ItemId == itemId);
        if (movementType is not null)
            query = query.Where(m => m.Type == movementType);
        if (from is not null)
        {
            var startUtc = BusinessTime.DayRangeUtc(from.Value).StartUtc;
            query = query.Where(m => m.OccurredAt >= startUtc);
        }
        if (to is not null)
        {
            var endUtc = BusinessTime.DayRangeUtc(to.Value).EndUtc;
            query = query.Where(m => m.OccurredAt < endUtc);
        }

        // Totals cover the whole filtered set; limit only trims the returned rows.
        var filtered = await query
            .OrderByDescending(m => m.OccurredAt)
            .ThenByDescending(m => m.Id)
            .ToListAsync(ct);

        var items = await _db.Items.AsNoTracking()
            .Where(i => i.Id == itemId)
            .ToDictionaryAsync(i => i.Id, ct);
        if (items.Count == 0)
        {
            var allIds = filtered.Select(m => m.ItemId).Distinct().ToList();
            items = await _db.Items.AsNoTracking()
                .Where(i => allIds.Contains(i.Id))
                .ToDictionaryAsync(i => i.Id, ct);
        }

        var hasFinancials = User.IsInRole(Roles.Owner) || User.IsInRole(Roles.Accountant);
        var invoices = new Dictionary<Guid, (string Number, Guid? CustomerId)>();
        var customerNames = new Dictionary<Guid, string>();
        if (hasFinancials)
        {
            var invoiceIds = filtered
                .Where(m => m.Type == MovementType.Sold && m.InvoiceId is not null)
                .Select(m => m.InvoiceId!.Value)
                .Distinct()
                .ToList();
            if (invoiceIds.Count > 0)
            {
                invoices = await _db.Invoices.AsNoTracking()
                    .Where(i => invoiceIds.Contains(i.Id))
                    .Select(i => new { i.Id, i.Number, i.CustomerId })
                    .ToDictionaryAsync(i => i.Id, i => (i.Number, i.CustomerId), ct);

                var customerIds = invoices.Values
                    .Where(i => i.CustomerId is not null)
                    .Select(i => i.CustomerId!.Value)
                    .Distinct()
                    .ToList();
                customerNames = await _db.Customers.AsNoTracking()
                    .Where(c => customerIds.Contains(c.Id))
                    .ToDictionaryAsync(c => c.Id, c => c.Name, ct);
            }
        }

        var dailyTotals = filtered
            .GroupBy(m => BusinessTime.LocalDate(m.OccurredAt))
            .Select(g => new
            {
                date = g.Key.ToString("yyyy-MM-dd"),
                received = g.Where(m => m.Type == MovementType.Received).Sum(m => m.Quantity),
                sold = g.Where(m => m.Type == MovementType.Sold).Sum(m => -m.Quantity),
                adjusted = g.Where(m => m.Type == MovementType.Adjusted).Sum(m => m.Quantity)
            })
            .OrderByDescending(x => x.date)
            .ToList();

        var rows = filtered.Take(take).Select(m =>
        {
            var row = new Dictionary<string, object?>
            {
                ["id"] = m.Id,
                ["itemId"] = m.ItemId,
                ["itemName"] = items.GetValueOrDefault(m.ItemId)?.Name,
                ["unit"] = items.GetValueOrDefault(m.ItemId)?.BaseUnit,
                ["type"] = m.Type.ToString(),
                ["quantity"] = m.Quantity,
                ["reason"] = m.Reason,
                ["supplierName"] = m.SupplierName,
                ["documentRef"] = m.DocumentRef,
                ["occurredAt"] = m.OccurredAt
            };

            if (hasFinancials)
            {
                row["unitCost"] = m.UnitCost;
                if (m.Type == MovementType.Sold
                    && m.InvoiceId is not null
                    && invoices.TryGetValue(m.InvoiceId.Value, out var invoice))
                {
                    row["invoiceId"] = m.InvoiceId;
                    row["invoiceNumber"] = invoice.Number;
                    row["customerName"] = invoice.CustomerId is null
                        ? null
                        : customerNames.GetValueOrDefault(invoice.CustomerId.Value);
                }
                else
                {
                    row["invoiceId"] = null;
                    row["invoiceNumber"] = null;
                    row["customerName"] = null;
                }
            }

            return row;
        }).ToList();

        return Ok(new { movements = rows, dailyTotals });
    }

    [HttpGet("bincard/{itemId:guid}")]
    [Authorize(Roles = Roles.AllCsv)]
    public async Task<IActionResult> BinCard(Guid itemId, CancellationToken ct)
    {
        // An empty bin card for another tenant's item would be misleading. The item query
        // filter makes the id look exactly like one that does not exist.
        if (!await _db.Items.AnyAsync(i => i.Id == itemId, ct))
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        var movements = await _db.StockMovements.AsNoTracking()
            .Where(m => m.ItemId == itemId).ToListAsync(ct);
        return Ok(StockCalculator.BinCard(movements));
    }

    private async Task<IActionResult> SaveMovementAsync(
        StockMovement movement,
        string operation,
        string? idempotencyKey,
        string? requestHash,
        CancellationToken ct,
        IDbContextTransaction? transaction = null)
    {
        _db.StockMovements.Add(movement);

        IdempotencyRecord? record = null;
        if (idempotencyKey is not null)
        {
            record = _idempotency.Start(operation, idempotencyKey, requestHash!, User.GetUserId());
            // 204 has no body, but the replay cache needs a marker so it can distinguish
            // a completed request from one that is still in flight.
            _idempotency.Complete(record, StatusCodes.Status204NoContent, new { }, movement.Id);
            _db.IdempotencyKeys.Add(record);
        }

        try
        {
            await _db.SaveChangesAsync(ct);
            if (transaction is not null)
                await transaction.CommitAsync(ct);
        }
        catch (DbUpdateException ex)
            when (idempotencyKey is not null
                  && DbErrors.IsUniqueViolation(ex, IdempotencyRecord.UniqueIndexName))
        {
            if (transaction is not null)
                await transaction.RollbackAsync(ct);
            _db.ChangeTracker.Clear();

            var winner = await _idempotency.FindAsync(operation, idempotencyKey, ct);
            if (winner is null)
                return ApiErrorResults.Conflict(
                    "idempotency_conflict",
                    "This Idempotency-Key is already being processed. Please retry.");
            if (winner.RequestHash != requestHash)
                return IdempotencyKeyReused();
            return Replay(winner);
        }

        return NoContent();
    }

    private IActionResult Replay(IdempotencyRecord record)
    {
        if (record.StatusCode == 0 || string.IsNullOrEmpty(record.ResponseJson))
            return ApiErrorResults.Conflict(
                "idempotency_conflict",
                "This Idempotency-Key is still being processed. Please retry.");

        return record.StatusCode == StatusCodes.Status204NoContent
            ? NoContent()
            : new ContentResult
            {
                Content = record.ResponseJson,
                ContentType = "application/json; charset=utf-8",
                StatusCode = record.StatusCode
            };
    }

    private static ObjectResult IdempotencyKeyReused() => ApiErrorResults.Conflict(
        "idempotency_conflict",
        "This Idempotency-Key was already used with a different request.",
        IdempotencyService.HeaderName);
}
