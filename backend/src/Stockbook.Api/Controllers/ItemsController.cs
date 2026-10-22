using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Domain.Entities;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record UnitConversionDto(string UnitName, decimal FactorToBase);
public record CreateItemRequest(string Name, string? Sku, string BaseUnit, decimal ReorderLevel, List<UnitConversionDto>? Conversions);

[Authorize]
[ApiController]
[Route("api/items")]
public class ItemsController : ControllerBase
{
    private readonly AppDbContext _db;
    public ItemsController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var items = await _db.Items.AsNoTracking().OrderBy(i => i.Name).ToListAsync(ct);

        var balances = await _db.StockMovements
            .GroupBy(m => m.ItemId)
            .Select(g => new { ItemId = g.Key, Balance = g.Sum(m => m.Quantity) })
            .ToDictionaryAsync(x => x.ItemId, x => x.Balance, ct);

        var result = items.Select(i =>
        {
            balances.TryGetValue(i.Id, out var balance);
            return new
            {
                i.Id, i.Name, i.Sku, i.BaseUnit, i.ReorderLevel,
                Balance = balance,
                IsLow = IsLowStock(balance, i.ReorderLevel)
            };
        });
        return Ok(result);
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var item = await _db.Items.AsNoTracking().FirstOrDefaultAsync(i => i.Id == id, ct);
        if (item is null) return NotFound();

        // (decimal?) keeps SUM() from failing on items with no movements yet; SQL returns NULL there.
        var balance = await _db.StockMovements
            .Where(m => m.ItemId == id)
            .SumAsync(m => (decimal?)m.Quantity, ct) ?? 0;

        return Ok(new
        {
            item.Id, item.Name, item.Sku, item.BaseUnit, item.ReorderLevel,
            Balance = balance,
            IsLow = IsLowStock(balance, item.ReorderLevel)
        });
    }

    [HttpPost]
    public async Task<IActionResult> Create(CreateItemRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Name)) return BadRequest("Name is required.");
        if (string.IsNullOrWhiteSpace(req.BaseUnit)) return BadRequest("BaseUnit is required.");

        var item = new Item
        {
            Name = req.Name.Trim(),
            Sku = req.Sku?.Trim(),
            BaseUnit = req.BaseUnit.Trim(),
            ReorderLevel = req.ReorderLevel,
            Conversions = (req.Conversions ?? new())
                .Select(c => new UnitConversion { UnitName = c.UnitName.Trim(), FactorToBase = c.FactorToBase })
                .ToList()
        };
        _db.Items.Add(item);
        await _db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(GetById), new { id = item.Id }, new { item.Id });
    }

    /// <summary>
    /// A reorder level of 0 means "no warning configured". Without the first check, every item
    /// with no movements would have balance 0 and be reported as low stock.
    /// </summary>
    private static bool IsLowStock(decimal balance, decimal reorderLevel) =>
        reorderLevel > 0 && balance <= reorderLevel;
}
