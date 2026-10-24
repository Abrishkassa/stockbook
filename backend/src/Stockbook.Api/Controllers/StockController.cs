using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Errors;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record ReceiveStockRequest(Guid ItemId, decimal Quantity, string Unit, string? Note);
public record AdjustStockRequest(Guid ItemId, decimal Quantity, string Unit, string Reason);

[Authorize]
[ApiController]
[Route("api/stock")]
public class StockController : ControllerBase
{
    private readonly AppDbContext _db;
    public StockController(AppDbContext db) => _db = db;

    [HttpPost("receive")]
    public async Task<IActionResult> Receive(ReceiveStockRequest req, CancellationToken ct)
    {
        var item = await _db.Items.FirstOrDefaultAsync(i => i.Id == req.ItemId, ct);
        if (item is null)
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        try
        {
            var qty = item.ToBase(req.Quantity, req.Unit);
            _db.StockMovements.Add(StockMovement.Receive(item.Id, qty, userId: null, req.Note));
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
        {
            return ApiErrorResults.BadRequest("invalid_unit", ex.Message, "unit");
        }

        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Signed: negative removes stock (damage, loss), positive adds (count correction). Reason is required.</summary>
    [HttpPost("adjust")]
    public async Task<IActionResult> Adjust(AdjustStockRequest req, CancellationToken ct)
    {
        var item = await _db.Items.FirstOrDefaultAsync(i => i.Id == req.ItemId, ct);
        if (item is null)
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        try
        {
            var qty = item.ToBase(req.Quantity, req.Unit);
            _db.StockMovements.Add(StockMovement.Adjust(item.Id, qty, req.Reason, userId: null));
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
        {
            return ApiErrorResults.BadRequest("invalid_unit", ex.Message, "unit");
        }

        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("bincard/{itemId:guid}")]
    public async Task<IActionResult> BinCard(Guid itemId, CancellationToken ct)
    {
        var movements = await _db.StockMovements.AsNoTracking()
            .Where(m => m.ItemId == itemId).ToListAsync(ct);
        return Ok(StockCalculator.BinCard(movements));
    }
}
