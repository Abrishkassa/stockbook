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
public record ReceiptLineRequest(
    Guid ItemId,
    decimal Quantity,
    string? Unit,
    decimal? UnitCost,
    decimal? SellingPrice,
    bool UpdatePrice);
public record CreateReceiptRequest(
    string? SupplierName,
    string? DocumentRef,
    List<ReceiptLineRequest>? Lines);
public record SetMovementCostRequest(decimal? UnitCost, string? Unit);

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
    /// instead of moving stock twice. This older single-line shape delegates to the same
    /// costing code as POST /api/stock/receipts.
    /// </summary>
    [HttpPost("receive")]
    [Authorize(Roles = Roles.OwnerWarehouse)]
    public Task<IActionResult> Receive(ReceiveStockRequest req, CancellationToken ct) =>
        CreateReceiptAsync(
            req.SupplierName,
            req.DocumentRef,
            new List<ReceiptLineRequest>
            {
                new(req.ItemId, req.Quantity, req.Unit, req.UnitCost, null, false)
            },
            IdempotencyOperations.StockReceive,
            returnBody: false,
            note: req.Note,
            ct);

    /// <summary>
    /// Multi-line purchase receipt. Every line is saved in one transaction, under the
    /// shared supplier and document reference. A line's unitCost is per the entered unit;
    /// the movement and the item average store cost per BASE unit.
    /// </summary>
    [HttpPost("receipts")]
    [Authorize(Roles = Roles.OwnerWarehouse)]
    public Task<IActionResult> Receipts(CreateReceiptRequest req, CancellationToken ct) =>
        CreateReceiptAsync(
            req.SupplierName,
            req.DocumentRef,
            req.Lines ?? new List<ReceiptLineRequest>(),
            IdempotencyOperations.StockReceipt,
            returnBody: true,
            note: null,
            ct);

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
    /// Receipts that still have no cost, newest first. The ledger stores base quantities
    /// only, so quantity and unit are returned in the item's base unit.
    /// </summary>
    [HttpGet("pending-costs")]
    [Authorize(Roles = Roles.CostWriteRoles)]
    public async Task<IActionResult> PendingCosts(
        [FromQuery] int? limit, CancellationToken ct)
    {
        var take = limit ?? 50;
        if (take is < 1 or > 200)
            return ApiErrorResults.BadRequest(
                "validation_error", "limit must be between 1 and 200.", "limit");

        var movements = await _db.StockMovements.AsNoTracking()
            .Where(m => m.Type == MovementType.Received && m.UnitCost == null)
            .OrderByDescending(m => m.OccurredAt)
            .ThenByDescending(m => m.Id)
            .Take(take)
            .ToListAsync(ct);

        var itemIds = movements.Select(m => m.ItemId).Distinct().ToList();
        var items = await _db.Items.AsNoTracking()
            .Where(i => itemIds.Contains(i.Id))
            .ToDictionaryAsync(i => i.Id, ct);

        return Ok(movements.Select(m =>
        {
            items.TryGetValue(m.ItemId, out var item);
            return new
            {
                m.Id,
                m.ItemId,
                itemName = item?.Name,
                quantity = m.Quantity,
                quantityBase = m.Quantity,
                unit = item?.BaseUnit,
                baseUnit = item?.BaseUnit,
                m.SupplierName,
                m.DocumentRef,
                occurredAt = m.OccurredAt,
                unitCost = m.UnitCost
            };
        }));
    }

    /// <summary>
    /// Fill in a missing receipt cost. The entered cost is per the entered unit, then the
    /// whole movement history is replayed under the item lock to rebuild the average.
    /// Existing invoice-line cost snapshots are never touched.
    /// </summary>
    [HttpPatch("movements/{id:guid}/cost")]
    [Authorize(Roles = Roles.CostWriteRoles)]
    public async Task<IActionResult> SetMovementCost(
        Guid id, SetMovementCostRequest req, CancellationToken ct)
    {
        if (req.UnitCost is null)
            return ApiErrorResults.BadRequest(
                "validation_error", "unitCost is required.", "unitCost");
        if (req.UnitCost < 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "Unit cost cannot be negative.", "unitCost");
        if (string.IsNullOrWhiteSpace(req.Unit))
            return ApiErrorResults.BadRequest(
                "validation_error", "Unit is required.", "unit");

        // Read outside the lock only to learn which item owns the movement. Everything
        // that decides money is read again after the item row is locked.
        var receipt = await _db.StockMovements.AsNoTracking()
            .FirstOrDefaultAsync(m => m.Id == id, ct);
        if (receipt is null)
            return ApiErrorResults.NotFound("movement_not_found", "Stock movement not found.");
        if (receipt.Type != MovementType.Received)
            return ApiErrorResults.Conflict(
                "not_a_receipt", "Only a received movement can carry a purchase cost.");
        if (receipt.UnitCost is not null)
            return ApiErrorResults.Conflict(
                "cost_already_set", "This receipt already has a cost.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        await _db.Database.ExecuteSqlInterpolatedAsync($"""
            SELECT "Id" FROM "Items"
            WHERE "BusinessId" = {_tenant.BusinessId} AND "Id" = {receipt.ItemId}
            FOR UPDATE
            """, ct);

        var movements = await _db.StockMovements
            .Where(m => m.ItemId == receipt.ItemId)
            .OrderBy(m => m.OccurredAt)
            .ThenBy(m => m.Id)
            .ToListAsync(ct);

        var movement = movements.FirstOrDefault(m => m.Id == id);
        if (movement is null)
            return ApiErrorResults.NotFound("movement_not_found", "Stock movement not found.");
        if (movement.Type != MovementType.Received)
            return ApiErrorResults.Conflict(
                "not_a_receipt", "Only a received movement can carry a purchase cost.");
        if (movement.UnitCost is not null)
            return ApiErrorResults.Conflict(
                "cost_already_set", "This receipt already has a cost.");

        var item = await _db.Items.FirstOrDefaultAsync(i => i.Id == receipt.ItemId, ct);
        if (item is null)
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        decimal costPerBase;
        try
        {
            var unitName = PriceList.CanonicalUnit(item, req.Unit)
                ?? throw new InvalidOperationException(
                    $"Item '{item.Name}' has no conversion for unit '{req.Unit}'.");
            costPerBase = AverageCost.RoundCost(
                req.UnitCost.Value / item.FactorFor(unitName));
        }
        catch (InvalidOperationException ex)
        {
            return ApiErrorResults.BadRequest("invalid_unit", ex.Message, "unit");
        }

        movement.UnitCost = costPerBase;
        item.AverageCostPerBase = AverageCost.Replay(movements);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(new
        {
            movement.Id,
            movement.ItemId,
            unitCostPerBase = costPerBase,
            averageCostPerBase = item.AverageCostPerBase
        });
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

    private sealed record PreparedReceiptLine(
        Item Item,
        ReceiptLineRequest Request,
        string UnitName,
        decimal BaseQuantity,
        decimal? CostPerBase,
        decimal? SellingPrice);

    /// <summary>
    /// Shared receipt writer for the old single-line endpoint and the multi-line one.
    /// Validation, item locking, average-cost updates, price writes, movements and the
    /// idempotency record all live in one transaction.
    /// </summary>
    private async Task<IActionResult> CreateReceiptAsync(
        string? supplierName,
        string? documentRef,
        List<ReceiptLineRequest> lines,
        string operation,
        bool returnBody,
        string? note,
        CancellationToken ct)
    {
        if (!IdempotencyService.TryReadKey(Request, out var idempotencyKey, out var keyError))
            return ApiErrorResults.BadRequest(
                "validation_error", keyError!, IdempotencyService.HeaderName);

        var requestHash = idempotencyKey is null ? null : IdempotencyService.HashRequest(
            new CreateReceiptRequest(supplierName, documentRef, lines));
        if (idempotencyKey is not null)
        {
            var existing = await _idempotency.FindAsync(operation, idempotencyKey, ct);
            if (existing is not null)
            {
                if (existing.RequestHash != requestHash)
                    return IdempotencyKeyReused();
                return Replay(existing);
            }
        }

        // Costs and selling prices are owner-only. Sending either as another role is a
        // hard 403, even when updatePrice is false, because the value itself is secret.
        if (!Roles.IsIn(User, Roles.PriceWriteRoles)
            && lines.Any(l => l is not null
                              && (l.UnitCost is not null || l.SellingPrice is not null || l.UpdatePrice)))
        {
            return ApiErrorResults.Forbidden(
                "forbidden", "Only an Owner can set a stock unit cost or selling price.");
        }

        if (lines.Count == 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "A receipt needs at least one line.", "lines");
        if (lines.Any(l => l is null))
            return ApiErrorResults.BadRequest(
                "validation_error", "Receipt lines cannot be null.", "lines");

        supplierName = string.IsNullOrWhiteSpace(supplierName) ? null : supplierName.Trim();
        documentRef = string.IsNullOrWhiteSpace(documentRef) ? null : documentRef.Trim();
        if (supplierName is { Length: > 200 })
            return ApiErrorResults.BadRequest(
                "validation_error", "Supplier name cannot be longer than 200 characters.", "supplierName");
        if (documentRef is { Length: > 100 })
            return ApiErrorResults.BadRequest(
                "validation_error", "Delivery reference cannot be longer than 100 characters.", "documentRef");

        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i];
            var field = $"lines[{i}]";
            if (line.ItemId == Guid.Empty)
                return ApiErrorResults.BadRequest(
                    "validation_error", "Every line needs an itemId.", $"{field}.itemId");
            if (line.Quantity <= 0)
                return ApiErrorResults.BadRequest(
                    "validation_error", "Quantity must be positive.", $"{field}.quantity");
            if (string.IsNullOrWhiteSpace(line.Unit))
                return ApiErrorResults.BadRequest(
                    "validation_error", "Every line needs a unit.", $"{field}.unit");
            if (line.UnitCost is < 0)
                return ApiErrorResults.BadRequest(
                    "validation_error", "Unit cost cannot be negative.", $"{field}.unitCost");
            if (line.SellingPrice is < 0)
                return ApiErrorResults.BadRequest(
                    "validation_error", "Selling price cannot be negative.", $"{field}.sellingPrice");
            if (line.UpdatePrice && line.SellingPrice is null)
                return ApiErrorResults.BadRequest(
                    "validation_error",
                    "sellingPrice is required when updatePrice is true.",
                    $"{field}.sellingPrice");
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var businessId = _tenant.BusinessId;
        var itemIds = lines.Select(l => l.ItemId).Distinct().OrderBy(id => id).ToList();

        // Lock every affected item in id order so two receipts (or a receipt and a sale)
        // cannot read the same on-hand balance and lose an average update.
        await _db.Database.ExecuteSqlInterpolatedAsync($"""
            SELECT "Id" FROM "Items"
            WHERE "BusinessId" = {businessId} AND "Id" = ANY({itemIds.ToArray()})
            ORDER BY "Id"
            FOR UPDATE
            """, ct);

        // A concurrent retry may have completed while this request waited for the locks.
        if (idempotencyKey is not null)
        {
            var existing = await _idempotency.FindAsync(operation, idempotencyKey, ct);
            if (existing is not null)
            {
                if (existing.RequestHash != requestHash)
                    return IdempotencyKeyReused();
                return Replay(existing);
            }
        }

        var items = await _db.Items
            .Where(i => itemIds.Contains(i.Id))
            .ToDictionaryAsync(i => i.Id, ct);

        var missing = itemIds.Where(id => !items.ContainsKey(id)).ToList();
        if (missing.Count > 0)
            return ApiErrorResults.BadRequest(
                "item_not_found",
                $"Unknown item(s) for this business: {string.Join(", ", missing)}.",
                "lines");

        List<PreparedReceiptLine> prepared;
        try
        {
            prepared = lines.Select(line =>
            {
                var item = items[line.ItemId];
                var unitName = PriceList.CanonicalUnit(item, line.Unit)
                    ?? throw new InvalidOperationException(
                        $"Item '{item.Name}' has no conversion for unit '{line.Unit}'.");
                var factor = item.FactorFor(unitName);
                var baseQuantity = Math.Round(
                    line.Quantity * factor, 3, MidpointRounding.AwayFromZero);
                if (baseQuantity <= 0)
                    throw new ArgumentException("Quantity is too small after unit conversion.");

                var costPerBase = line.UnitCost is null
                    ? (decimal?)null
                    : AverageCost.RoundCost(line.UnitCost.Value / factor);
                var sellingPrice = line.SellingPrice is null
                    ? (decimal?)null
                    : PriceList.RoundPrice(line.SellingPrice.Value);

                return new PreparedReceiptLine(
                    item, line, unitName, baseQuantity, costPerBase, sellingPrice);
            }).ToList();
        }
        catch (InvalidOperationException ex)
        {
            return ApiErrorResults.BadRequest("invalid_unit", ex.Message, "unit");
        }
        catch (ArgumentException ex)
        {
            return ApiErrorResults.BadRequest("validation_error", ex.Message, "quantity");
        }

        var balances = await _db.StockMovements
            .Where(m => itemIds.Contains(m.ItemId))
            .GroupBy(m => m.ItemId)
            .Select(g => new { ItemId = g.Key, Balance = g.Sum(m => m.Quantity) })
            .ToDictionaryAsync(x => x.ItemId, x => x.Balance, ct);
        var onHand = itemIds.ToDictionary(id => id, id => balances.GetValueOrDefault(id));

        var currentUserId = User.GetUserId();
        var now = DateTime.UtcNow;
        var saved = new List<(StockMovement Movement, PreparedReceiptLine Line)>();

        foreach (var line in prepared)
        {
            var item = line.Item;

            // Multiple lines for the same item must see the on-hand created by earlier
            // lines in this same receipt, not only the pre-receipt balance.
            if (line.CostPerBase is { } costPerBase)
            {
                item.AverageCostPerBase = AverageCost.Apply(
                    onHand[item.Id], item.AverageCostPerBase, line.BaseQuantity, costPerBase);
                item.LastCostPerBase = costPerBase;
            }
            onHand[item.Id] += line.BaseQuantity;

            if (line.Request.UpdatePrice && line.SellingPrice is { } sellingPrice)
                await PriceList.SetAsync(
                    _db, item, line.UnitName, sellingPrice, currentUserId, now, ct);

            var movement = StockMovement.Receive(
                item.Id, line.BaseQuantity, currentUserId, note,
                supplierName, documentRef, line.CostPerBase);
            _db.StockMovements.Add(movement);
            saved.Add((movement, line));
        }

        var response = new
        {
            supplierName,
            documentRef,
            lines = saved.Select(x => new
            {
                x.Movement.Id,
                x.Movement.ItemId,
                itemName = x.Line.Item.Name,
                x.Line.Request.Quantity,
                x.Line.UnitName,
                x.Line.BaseQuantity,
                baseUnit = x.Line.Item.BaseUnit,
                unitCostPerBase = x.Line.CostPerBase,
                unitCost = x.Line.Request.UnitCost,
                sellingPrice = x.Line.SellingPrice
            }).ToList()
        };

        IdempotencyRecord? record = null;
        if (idempotencyKey is not null)
        {
            record = _idempotency.Start(operation, idempotencyKey, requestHash!, currentUserId);
            _idempotency.Complete(
                record,
                returnBody ? StatusCodes.Status201Created : StatusCodes.Status204NoContent,
                returnBody ? (object)response : new { },
                saved[0].Movement.Id);
            _db.IdempotencyKeys.Add(record);
        }

        try
        {
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateException ex)
            when (idempotencyKey is not null
                  && DbErrors.IsUniqueViolation(ex, IdempotencyRecord.UniqueIndexName))
        {
            await tx.RollbackAsync(ct);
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
        catch (DbUpdateException ex) when (DbErrors.IsUniqueViolation(ex))
        {
            // Two owners writing the same (item, unit) price at once: one current row wins.
            await tx.RollbackAsync(ct);
            return ApiErrorResults.Conflict(
                "price_conflict",
                "A price for this item and unit was changed at the same time. Please retry.");
        }

        return returnBody
            ? StatusCode(StatusCodes.Status201Created, response)
            : NoContent();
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
