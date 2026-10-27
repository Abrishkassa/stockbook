using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record UnitConversionDto(string UnitName, decimal FactorToBase);
public record CreateItemRequest(string Name, string? Sku, string BaseUnit, decimal ReorderLevel, List<UnitConversionDto>? Conversions);
public record UpdateItemRequest(
    string? Name,
    string? Sku,
    string? BaseUnit,
    decimal? ReorderLevel,
    List<UnitConversionDto>? SellingUnits);

[ApiController]
[Route("api/items")]
public class ItemsController : ControllerBase
{
    private readonly AppDbContext _db;
    public ItemsController(AppDbContext db) => _db = db;

    [HttpGet]
    [Authorize(Roles = Roles.AllCsv)]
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
            return Shape(i, balance);
        });
        return Ok(result);
    }

    [HttpGet("{id:guid}")]
    [Authorize(Roles = Roles.AllCsv)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var item = await _db.Items.AsNoTracking().FirstOrDefaultAsync(i => i.Id == id, ct);
        if (item is null)
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        var balance = await Balance(id, ct);
        return Ok(Shape(item, balance));
    }

    [HttpPost]
    [Authorize(Roles = Roles.OwnerWarehouse)]
    public async Task<IActionResult> Create(CreateItemRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Name))
            return ApiErrorResults.BadRequest("validation_error", "Name is required.", "name");
        if (string.IsNullOrWhiteSpace(req.BaseUnit))
            return ApiErrorResults.BadRequest("validation_error", "BaseUnit is required.", "baseUnit");
        if (req.ReorderLevel < 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "ReorderLevel cannot be negative.", "reorderLevel");

        var baseUnit = req.BaseUnit.Trim();
        var conversions = req.Conversions ?? new();
        var conversionError = ValidateConversions(baseUnit, conversions);
        if (conversionError is not null)
            return ApiErrorResults.BadRequest("validation_error", conversionError, "sellingUnits");

        var item = new Item
        {
            Name = req.Name.Trim(),
            Sku = string.IsNullOrWhiteSpace(req.Sku) ? null : req.Sku.Trim(),
            BaseUnit = baseUnit,
            ReorderLevel = req.ReorderLevel,
            Conversions = conversions.Select(ToConversion).ToList()
        };
        _db.Items.Add(item);
        await _db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(GetById), new { id = item.Id }, Shape(item, 0));
    }

    /// <summary>
    /// Partial update. Null means "leave unchanged". A selling unit's factor can change
    /// safely: invoices and stock movements store their own snapshot of it. The base unit
    /// is immutable once the item has any stock movement, because that would reinterpret
    /// every historical quantity.
    /// </summary>
    [HttpPatch("{id:guid}")]
    [Authorize(Roles = Roles.OwnerWarehouse)]
    public async Task<IActionResult> Update(Guid id, UpdateItemRequest req, CancellationToken ct)
    {
        var item = await _db.Items.FirstOrDefaultAsync(i => i.Id == id, ct);
        if (item is null)
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        if (req.Name is not null && string.IsNullOrWhiteSpace(req.Name))
            return ApiErrorResults.BadRequest("validation_error", "Name cannot be empty.", "name");
        if (req.BaseUnit is not null && string.IsNullOrWhiteSpace(req.BaseUnit))
            return ApiErrorResults.BadRequest("validation_error", "BaseUnit cannot be empty.", "baseUnit");
        if (req.ReorderLevel is < 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "ReorderLevel cannot be negative.", "reorderLevel");

        var newBaseUnit = req.BaseUnit?.Trim();
        if (newBaseUnit is not null &&
            !string.Equals(newBaseUnit, item.BaseUnit, StringComparison.OrdinalIgnoreCase))
        {
            var hasMovements = await _db.StockMovements.AnyAsync(m => m.ItemId == id, ct);
            if (hasMovements)
                return ApiErrorResults.Conflict(
                    "base_unit_locked",
                    "The base unit cannot change after this item has stock movements.");

            item.BaseUnit = newBaseUnit;
        }

        var conversions = req.SellingUnits ?? item.Conversions
            .Select(c => new UnitConversionDto(c.UnitName, c.FactorToBase))
            .ToList();
        var conversionError = ValidateConversions(item.BaseUnit, conversions);
        if (conversionError is not null)
            return ApiErrorResults.BadRequest("validation_error", conversionError, "sellingUnits");

        if (req.Name is not null) item.Name = req.Name.Trim();
        if (req.Sku is not null) item.Sku = string.IsNullOrWhiteSpace(req.Sku) ? null : req.Sku.Trim();
        if (req.ReorderLevel is not null) item.ReorderLevel = req.ReorderLevel.Value;

        if (req.SellingUnits is not null)
        {
            // Owned collection: clearing marks the old rows for deletion; adding the new
            // rows makes EF write both halves in one SaveChanges.
            item.Conversions.Clear();
            foreach (var conversion in conversions)
                item.Conversions.Add(ToConversion(conversion));
        }

        await _db.SaveChangesAsync(ct);
        return Ok(Shape(item, await Balance(id, ct)));
    }

    private async Task<decimal> Balance(Guid itemId, CancellationToken ct) =>
        // (decimal?) keeps SUM() from failing on an item with no movements yet.
        await _db.StockMovements
            .Where(m => m.ItemId == itemId)
            .SumAsync(m => (decimal?)m.Quantity, ct) ?? 0;

    private static object Shape(Item item, decimal balance) => new
    {
        item.Id,
        item.Name,
        item.Sku,
        item.BaseUnit,
        item.ReorderLevel,
        balance,
        isLow = StockCalculator.IsLowStock(balance, item.ReorderLevel),
        sellingUnits = item.Conversions
            .OrderBy(c => c.UnitName)
            .Select(c => new { c.UnitName, c.FactorToBase })
    };

    private static UnitConversion ToConversion(UnitConversionDto dto) => new()
    {
        UnitName = dto.UnitName.Trim(),
        FactorToBase = dto.FactorToBase
    };

    private static string? ValidateConversions(
        string baseUnit, IEnumerable<UnitConversionDto> conversions)
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var conversion in conversions)
        {
            if (string.IsNullOrWhiteSpace(conversion.UnitName))
                return "Every selling unit needs a name.";
            if (conversion.FactorToBase <= 0)
                return $"The factor for '{conversion.UnitName}' must be positive.";
            if (string.Equals(conversion.UnitName.Trim(), baseUnit, StringComparison.OrdinalIgnoreCase))
                return $"'{conversion.UnitName}' is already the base unit.";
            if (!names.Add(conversion.UnitName.Trim()))
                return $"The selling unit '{conversion.UnitName}' is listed more than once.";
        }

        return null;
    }
}
