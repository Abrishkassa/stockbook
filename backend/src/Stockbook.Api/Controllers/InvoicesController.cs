using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Api.Idempotency;
using Stockbook.Application.Abstractions;
using Stockbook.Application.Reports;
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
    List<CreateInvoiceLineRequest>? Lines,
    string? PaymentMethod,
    Guid? ReceivingAccountId,
    string? PaymentReference);

public record VoidRequest(string Reason);

[Authorize(Roles = Roles.OwnerSalesAccountant)]
[ApiController]
[Route("api/invoices")]
public class InvoicesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantProvider _tenant;
    private readonly IdempotencyService _idempotency;

    public InvoicesController(
        AppDbContext db, ITenantProvider tenant, IdempotencyService idempotency)
    {
        _db = db;
        _tenant = tenant;
        _idempotency = idempotency;
    }

    /// <summary>
    /// Creates a cash or credit invoice and one stock movement per line, atomically.
    /// Insufficient stock blocks the sale with a 409 and leaves nothing written.
    /// An Idempotency-Key header makes a retry return the original invoice instead of
    /// creating a second one.
    /// </summary>
    [HttpPost]
    [Authorize(Roles = Roles.OwnerSales)]
    public async Task<IActionResult> Create(CreateInvoiceRequest req, CancellationToken ct)
    {
        if (!IdempotencyService.TryReadKey(Request, out var idempotencyKey, out var keyError))
            return ApiErrorResults.BadRequest(
                "validation_error", keyError!, IdempotencyService.HeaderName);

        var requestHash = idempotencyKey is null ? null : IdempotencyService.HashRequest(req);
        if (idempotencyKey is not null)
        {
            var existing = await _idempotency.FindAsync(
                IdempotencyOperations.InvoiceCreate, idempotencyKey, ct);
            if (existing is not null)
            {
                if (existing.RequestHash != requestHash)
                    return IdempotencyKeyReused();
                return Replay(existing);
            }
        }

        // ---- validation first: nothing has been written yet ----
        if (!Enum.TryParse<InvoiceType>(req.Type, ignoreCase: true, out var type))
            return ApiErrorResults.BadRequest(
                "unknown_invoice_type",
                $"Unknown invoice type '{req.Type}'. Use Cash or Credit.",
                "type");

        if (req.Lines is null || req.Lines.Count == 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "An invoice needs at least one line.", "lines");
        if (req.Lines.Any(l => l is null))
            return ApiErrorResults.BadRequest(
                "validation_error", "Invoice lines cannot be null.", "lines");

        if (type == InvoiceType.Credit && req.CustomerId is null)
            return ApiErrorResults.BadRequest(
                "validation_error", "A credit invoice needs a customerId.", "customerId");

        var paymentReference = string.IsNullOrWhiteSpace(req.PaymentReference)
            ? null
            : req.PaymentReference.Trim();
        if (paymentReference is { Length: > 100 })
            return ApiErrorResults.BadRequest(
                "validation_error",
                "Payment reference cannot be longer than 100 characters.",
                "paymentReference");

        PaymentMethod? paymentMethod = null;
        ReceivingAccount? receivingAccount = null;
        if (type == InvoiceType.Credit)
        {
            // A credit sale is unpaid, so it cannot carry a method, account or reference.
            if (!string.IsNullOrWhiteSpace(req.PaymentMethod)
                || req.ReceivingAccountId is not null
                || paymentReference is not null)
            {
                return ApiErrorResults.BadRequest(
                    "validation_error",
                    "A credit invoice cannot have a payment method, receiving account or reference.",
                    "paymentMethod");
            }
        }
        else
        {
            // Old clients that only sent type=Cash keep working; cash is the default method.
            if (string.IsNullOrWhiteSpace(req.PaymentMethod))
            {
                paymentMethod = PaymentMethod.Cash;
            }
            else if (!Enum.TryParse<PaymentMethod>(req.PaymentMethod, ignoreCase: true, out var parsed)
                     || !Enum.IsDefined(parsed)
                     || parsed == PaymentMethod.Cheque)
            {
                return ApiErrorResults.BadRequest(
                    "unknown_payment_method",
                    $"Unknown payment method '{req.PaymentMethod}'. Use Cash, BankTransfer or MobileMoney.",
                    "paymentMethod");
            }
            else
            {
                paymentMethod = parsed;
            }

            var (account, ruleError) = await ReceivingAccountRules.ValidateAsync(
                _db, paymentMethod.Value, req.ReceivingAccountId, paymentReference,
                "paymentReference", ct);
            if (ruleError is not null)
                return ApiErrorResults.BadRequest(
                    ruleError.Code, ruleError.Message, ruleError.Field);
            receivingAccount = account;
        }

        // Every statement below runs inside this transaction. Anything that throws or
        // returns without CommitAsync leaves no invoice, no movements and no number use.
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var businessId = _tenant.BusinessId;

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

        // Lock every affected item before reading its balance. Sorting the ids gives
        // simultaneous invoices a consistent lock order, so two products sold on
        // crossing lines cannot deadlock.
        var itemIds = req.Lines.Select(l => l.ItemId).Distinct().OrderBy(id => id).ToList();
        await _db.Database.ExecuteSqlInterpolatedAsync($"""
            SELECT "Id" FROM "Items"
            WHERE "BusinessId" = {businessId} AND "Id" = ANY({itemIds.ToArray()})
            ORDER BY "Id"
            FOR UPDATE
            """, ct);

        // A concurrent retry can finish while this request waits for the row locks.
        // Re-check the key after the wait so a completed sale is replayed, not rejected
        // as a second oversell.
        if (idempotencyKey is not null)
        {
            var existing = await _idempotency.FindAsync(
                IdempotencyOperations.InvoiceCreate, idempotencyKey, ct);
            if (existing is not null)
            {
                if (existing.RequestHash != requestHash)
                    return IdempotencyKeyReused();
                return Replay(existing);
            }
        }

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

        // Freeze the cost that applies at this moment on every line. Items were locked
        // above, so a simultaneous receipt cannot change the average between the read and
        // the save. A missing average stays null = "cost unknown".
        foreach (var line in lines)
        {
            var item = items[line.ItemId];
            if (item.AverageCostPerBase is { } costPerBase)
            {
                line.CostPerBaseUnit = costPerBase;
                line.LineCost = AverageCost.LineCost(line.BaseQuantity, costPerBase);
            }
        }

        // ---- insufficient stock blocks the whole invoice, per item across all lines ----
        var onHand = await _db.StockMovements
            .Where(m => itemIds.Contains(m.ItemId))
            .GroupBy(m => m.ItemId)
            .Select(g => new { ItemId = g.Key, Balance = g.Sum(m => m.Quantity) })
            .ToDictionaryAsync(x => x.ItemId, x => x.Balance, ct);

        var shortages = new List<InsufficientStockDetail>();
        foreach (var group in lines.GroupBy(l => l.ItemId).OrderBy(g => g.Key))
        {
            onHand.TryGetValue(group.Key, out var available);
            var requested = group.Sum(l => l.BaseQuantity);
            if (requested <= available) continue;

            var item = items[group.Key];
            shortages.Add(new InsufficientStockDetail(
                item.Id, item.Name, requested, available, item.BaseUnit));
        }

        if (shortages.Count > 0)
            return InsufficientStock.Result(
                shortages, "Not enough stock to save this sale.");

        // ---- claim the invoice number (row lock serialises simultaneous requests) ----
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

        // Only the Owner may backdate a transaction. Ignoring Sales' supplied date here
        // keeps every past daily report fixed even if an old client posts one.
        var issuedAt = Dates.AsUtc(
            User.IsInRole(Roles.Owner) && req.IssuedAt is not null
                ? req.IssuedAt.Value
                : DateTime.UtcNow);
        var currentUserId = User.GetUserId();
        var createdByName = await UserDisplayNames.FindAsync(
            _db, _tenant.BusinessId, currentUserId, ct);

        var invoice = new Invoice
        {
            Number = InvoiceNumbering.Format(sequence, issuedAt),
            Type = type,
            CustomerId = req.CustomerId,
            IssuedAt = issuedAt,
            DueDate = req.DueDate is null ? null : Dates.AsUtc(req.DueDate.Value),
            Method = paymentMethod,
            ReceivingAccountId = receivingAccount?.Id,
            PaymentReference = paymentReference,
            Lines = lines,
            CreatedByUserId = currentUserId
        };

        _db.Invoices.Add(invoice);
        foreach (var line in lines)
        {
            _db.StockMovements.Add(
                StockMovement.Sell(line.ItemId, line.BaseQuantity, currentUserId, invoice.Id));
        }

        var response = new
        {
            invoice.Id,
            invoice.Number,
            type = invoice.Type.ToString(),
            invoice.Total,
            paymentMethod = paymentMethod?.ToString(),
            receivingAccountId = receivingAccount?.Id,
            receivingAccountName = receivingAccount?.Name,
            paymentReference,
            createdByUserId = currentUserId,
            createdByName,
            voided = false
        };

        IdempotencyRecord? idempotencyRecord = null;
        if (idempotencyKey is not null)
        {
            idempotencyRecord = _idempotency.Start(
                IdempotencyOperations.InvoiceCreate, idempotencyKey, requestHash!, currentUserId);
            _idempotency.Complete(idempotencyRecord, StatusCodes.Status201Created, response, invoice.Id);
            _db.IdempotencyKeys.Add(idempotencyRecord);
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
            // Two concurrent requests used the same key. Postgres made the loser wait for
            // the winner to commit, so the winner's response is now available to replay.
            await tx.RollbackAsync(ct);
            _db.ChangeTracker.Clear();

            var winner = await _idempotency.FindAsync(
                IdempotencyOperations.InvoiceCreate, idempotencyKey, ct);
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
            // The number was taken by a manual insert. Fail loudly; the transaction rolls back.
            return ApiErrorResults.Conflict(
                "invoice_number_conflict",
                $"Invoice number '{invoice.Number}' already exists. Nothing was saved; please retry.");
        }

        return CreatedAtAction(nameof(GetById), new { id = invoice.Id }, response);
    }

    /// <summary>Newest first, with optional business-day range, customer and limit.</summary>
    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        [FromQuery] Guid? customerId,
        [FromQuery] int? limit,
        CancellationToken ct)
    {
        if (from is not null && to is not null && from > to)
            return ApiErrorResults.BadRequest(
                "validation_error", "'from' cannot be after 'to'.", "from");

        var take = limit ?? 50;
        if (take is < 1 or > 200)
            return ApiErrorResults.BadRequest(
                "validation_error", "limit must be between 1 and 200.", "limit");

        var query = _db.Invoices.AsNoTracking().Include(i => i.Lines).AsQueryable();

        if (from is not null)
        {
            var startUtc = BusinessTime.DayRangeUtc(from.Value).StartUtc;
            query = query.Where(i => i.IssuedAt >= startUtc);
        }
        if (to is not null)
        {
            var endUtc = BusinessTime.DayRangeUtc(to.Value).EndUtc;
            query = query.Where(i => i.IssuedAt < endUtc);
        }
        if (customerId is not null)
            query = query.Where(i => i.CustomerId == customerId);

        var invoices = await query
            .OrderByDescending(i => i.IssuedAt)
            .ThenByDescending(i => i.Number)
            .Take(take)
            .ToListAsync(ct);

        var customerIds = invoices
            .Where(i => i.CustomerId is not null)
            .Select(i => i.CustomerId!.Value)
            .Distinct()
            .ToList();

        var names = await _db.Customers.AsNoTracking()
            .Where(c => customerIds.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => c.Name, ct);

        var accountIds = invoices
            .Where(i => i.ReceivingAccountId is not null)
            .Select(i => i.ReceivingAccountId!.Value)
            .Distinct()
            .ToList();
        var accountNames = await _db.ReceivingAccounts.AsNoTracking()
            .Where(a => accountIds.Contains(a.Id))
            .ToDictionaryAsync(a => a.Id, a => a.Name, ct);

        var createdByNames = await UserDisplayNames.LoadAsync(
            _db, _tenant.BusinessId, invoices.Select(i => i.CreatedByUserId), ct);

        var result = invoices.Select(i => new
        {
            i.Id,
            i.Number,
            i.IssuedAt,
            type = i.Type.ToString(),
            i.CustomerId,
            customerName = i.CustomerId is null ? null : names.GetValueOrDefault(i.CustomerId.Value),
            i.DueDate,
            i.Total,
            paymentMethod = i.Type == InvoiceType.Credit
                ? null
                : (i.Method ?? PaymentMethod.Cash).ToString(),
            i.ReceivingAccountId,
            receivingAccountName = i.ReceivingAccountId is null
                ? null
                : accountNames.GetValueOrDefault(i.ReceivingAccountId.Value),
            i.PaymentReference,
            voided = i.IsVoided,
            i.VoidedAt,
            i.VoidReason,
            i.CreatedByUserId,
            createdByName = i.CreatedByUserId is null
                ? null
                : createdByNames.GetValueOrDefault(i.CreatedByUserId.Value),
            i.VoidedByUserId
        });

        return Ok(result);
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        // Owned lines are loaded with the invoice automatically.
        var invoice = await _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)
            .FirstOrDefaultAsync(i => i.Id == id, ct);
        if (invoice is null)
            return ApiErrorResults.NotFound("invoice_not_found", "Invoice not found.");

        // Accountant cannot call /api/items, so every line carries its item name here.
        var itemIds = invoice.Lines.Select(l => l.ItemId).Distinct().ToList();
        var itemNames = await _db.Items.AsNoTracking()
            .Where(i => itemIds.Contains(i.Id))
            .ToDictionaryAsync(i => i.Id, i => i.Name, ct);

        var customerName = invoice.CustomerId is null
            ? null
            : await _db.Customers.AsNoTracking()
                .Where(c => c.Id == invoice.CustomerId)
                .Select(c => c.Name)
                .FirstOrDefaultAsync(ct);

        var receivingAccountName = invoice.ReceivingAccountId is null
            ? null
            : await _db.ReceivingAccounts.AsNoTracking()
                .Where(a => a.Id == invoice.ReceivingAccountId)
                .Select(a => a.Name)
                .FirstOrDefaultAsync(ct);

        var createdByName = await UserDisplayNames.FindAsync(
            _db, _tenant.BusinessId, invoice.CreatedByUserId, ct);
        var voidedByName = await UserDisplayNames.FindAsync(
            _db, _tenant.BusinessId, invoice.VoidedByUserId, ct);

        return Ok(new
        {
            invoice.Id,
            invoice.Number,
            type = invoice.Type.ToString(),
            invoice.CustomerId,
            customerName,
            invoice.IssuedAt,
            invoice.DueDate,
            invoice.Total,
            paymentMethod = invoice.Type == InvoiceType.Credit
                ? null
                : (invoice.Method ?? PaymentMethod.Cash).ToString(),
            invoice.ReceivingAccountId,
            receivingAccountName,
            invoice.PaymentReference,
            voided = invoice.IsVoided,
            invoice.VoidedAt,
            invoice.VoidReason,
            invoice.VoidedByUserId,
            voidedByName,
            invoice.CreatedByUserId,
            createdByName,
            lines = invoice.Lines.Select(l => new
            {
                l.ItemId,
                itemName = itemNames.GetValueOrDefault(l.ItemId),
                l.UnitName,
                l.Quantity,
                l.UnitPrice,
                l.FactorToBase,
                l.BaseQuantity,
                l.LineTotal
            })
        });
    }

    /// <summary>
    /// Owner-only. Marks the invoice void and returns its sold stock with VoidReversal
    /// movements. Nothing is deleted or edited; the void and its reason stay on the row.
    /// </summary>
    [HttpPost("{id:guid}/void")]
    [Authorize(Roles = Roles.Owner)]
    public async Task<IActionResult> Void(Guid id, VoidRequest req, CancellationToken ct)
    {
        var invoice = await _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)
            .FirstOrDefaultAsync(i => i.Id == id, ct);
        if (invoice is null)
            return ApiErrorResults.NotFound("invoice_not_found", "Invoice not found.");
        if (invoice.IsVoided)
            return ApiErrorResults.Conflict("already_voided", "This invoice is already voided.");

        var reason = req.Reason?.Trim() ?? "";
        if (reason.Length == 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "A void reason is required.", "reason");
        if (reason.Length > 500)
            return ApiErrorResults.BadRequest(
                "validation_error", "The void reason cannot be longer than 500 characters.", "reason");

        var currentUserId = User.GetUserId();
        var createdByName = await UserDisplayNames.FindAsync(
            _db, _tenant.BusinessId, invoice.CreatedByUserId, ct);
        var voidedByName = await UserDisplayNames.FindAsync(
            _db, _tenant.BusinessId, currentUserId, ct);
        var now = DateTime.UtcNow;
        var movementReason = $"Voided {invoice.Number}: {reason}";
        if (movementReason.Length > 500) movementReason = movementReason[..500];

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        // Claim the void with one conditional UPDATE. If two requests race, the second
        // waits for the first transaction and then updates zero rows, so stock is reversed
        // exactly once. Checking IsVoided above is only for a fast, friendly answer.
        var claimed = await _db.Invoices
            .Where(i => i.Id == id && i.VoidedAt == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(i => i.VoidedAt, now)
                .SetProperty(i => i.VoidReason, reason)
                .SetProperty(i => i.VoidedByUserId, currentUserId), ct);

        if (claimed == 0)
        {
            await tx.RollbackAsync(ct);
            return ApiErrorResults.Conflict("already_voided", "This invoice is already voided.");
        }

        var sold = await _db.StockMovements
            .Where(m => m.InvoiceId == id && m.Type == MovementType.Sold)
            .ToListAsync(ct);

        foreach (var movement in sold)
        {
            // Sold quantities are negative; the reversal is the matching positive quantity.
            _db.StockMovements.Add(StockMovement.VoidReversal(
                movement.ItemId, -movement.Quantity, invoice.Id, movementReason, currentUserId));
        }

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(new
        {
            invoice.Id,
            invoice.Number,
            type = invoice.Type.ToString(),
            invoice.Total,
            voided = true,
            VoidedAt = now,
            VoidReason = reason,
            VoidedByUserId = currentUserId,
            voidedByName,
            invoice.CreatedByUserId,
            createdByName
        });
    }

    private IActionResult Replay(IdempotencyRecord record)
    {
        if (record.StatusCode == 0 || string.IsNullOrEmpty(record.ResponseJson))
            return ApiErrorResults.Conflict(
                "idempotency_conflict",
                "This Idempotency-Key is still being processed. Please retry.");

        var location = IdempotencyOperations.Location(record.Operation, record.ResourceId);
        if (location is not null) Response.Headers.Location = location;

        return new ContentResult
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
