using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Api.Idempotency;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record ReceiveStockRequest(Guid ItemId, decimal Quantity, string Unit, string? Note);
public record AdjustStockRequest(Guid ItemId, decimal Quantity, string Unit, string Reason);

[ApiController]
[Route("api/stock")]
public class StockController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IdempotencyService _idempotency;

    public StockController(AppDbContext db, IdempotencyService idempotency)
    {
        _db = db;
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

        var item = await _db.Items.FirstOrDefaultAsync(i => i.Id == req.ItemId, ct);
        if (item is null)
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        StockMovement movement;
        try
        {
            var qty = item.ToBase(req.Quantity, req.Unit);
            movement = StockMovement.Receive(item.Id, qty, User.GetUserId(), req.Note);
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

        var item = await _db.Items.FirstOrDefaultAsync(i => i.Id == req.ItemId, ct);
        if (item is null)
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        if (string.IsNullOrWhiteSpace(req.Reason))
            return ApiErrorResults.BadRequest(
                "validation_error", "An adjustment needs a reason.", "reason");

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

        return await SaveMovementAsync(
            movement, IdempotencyOperations.StockAdjust, idempotencyKey, requestHash, ct);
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
        CancellationToken ct)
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
        }
        catch (DbUpdateException ex)
            when (idempotencyKey is not null
                  && DbErrors.IsUniqueViolation(ex, IdempotencyRecord.UniqueIndexName))
        {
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
