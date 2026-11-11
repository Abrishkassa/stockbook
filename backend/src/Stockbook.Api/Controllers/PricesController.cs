using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Domain.Entities;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record PriceEntryRequest(string? UnitName, decimal Price);
public record BulkPriceEntryRequest(Guid ItemId, string? UnitName, decimal Price);

[ApiController]
[Route("api/prices")]
public class PricesController : ControllerBase
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly AppDbContext _db;
    public PricesController(AppDbContext db) => _db = db;

    /// <summary>Every item with its current prices, including items with no price rows.</summary>
    [HttpGet]
    [Authorize(Roles = Roles.PriceReadRoles)]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var items = await _db.Items.AsNoTracking().OrderBy(i => i.Name).ToListAsync(ct);
        var prices = await _db.ItemPrices.AsNoTracking().ToListAsync(ct);
        var byItem = prices
            .GroupBy(p => p.ItemId)
            .ToDictionary(g => g.Key, g => g.OrderBy(p => p.UnitName).ToList());

        return Ok(items.Select(item =>
        {
            byItem.TryGetValue(item.Id, out var itemPrices);
            return new
            {
                item.Id,
                item.Name,
                item.BaseUnit,
                prices = (itemPrices ?? new List<ItemPrice>()).Select(p => new
                {
                    p.UnitName,
                    p.Price,
                    p.UpdatedAt,
                    p.UpdatedByUserId
                }).ToList()
            };
        }));
    }

    /// <summary>
    /// Set one or more prices for one item. Accepts either a raw array or
    /// <c>{ "prices": [...] }</c>. The whole request is atomic and every write appends
    /// an ItemPriceHistory row.
    /// </summary>
    [HttpPut("{itemId:guid}")]
    [Authorize(Roles = Roles.PriceWriteRoles)]
    public async Task<IActionResult> Set(Guid itemId, JsonElement body, CancellationToken ct)
    {
        var item = await _db.Items.FirstOrDefaultAsync(i => i.Id == itemId, ct);
        if (item is null)
            return ApiErrorResults.NotFound("item_not_found", "Item not found.");

        var entries = ReadEntries(body);
        if (entries is null)
            return ApiErrorResults.BadRequest(
                "validation_error",
                "Send prices as an array or as { prices: [...] }.",
                "prices");
        if (entries.Count == 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "At least one price is required.", "prices");

        var planned = new List<(string UnitName, decimal Price)>();
        var seenUnits = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var entry in entries)
        {
            var unitName = PriceList.CanonicalUnit(item, entry.UnitName);
            if (unitName is null)
                return ApiErrorResults.BadRequest(
                    "invalid_unit",
                    $"Item '{item.Name}' has no unit '{entry.UnitName}'.",
                    "prices");
            if (entry.Price < 0)
                return ApiErrorResults.BadRequest(
                    "validation_error", "Price cannot be negative.", "prices");
            if (!seenUnits.Add(unitName))
                return ApiErrorResults.BadRequest(
                    "validation_error",
                    $"The unit '{unitName}' is listed more than once.",
                    "prices");

            planned.Add((unitName, PriceList.RoundPrice(entry.Price)));
        }

        var userId = User.GetUserId();
        var now = DateTime.UtcNow;

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        foreach (var (unitName, price) in planned)
            await PriceList.SetAsync(_db, item, unitName, price, userId, now, ct);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(new
        {
            item.Id,
            prices = planned.Select(p => new { p.UnitName, p.Price }).ToList()
        });
    }

    /// <summary>
    /// Bulk price write. Two body shapes:
    /// <list type="bullet">
    /// <item>an array (or { prices: [...] }) of { itemId, unitName, price };</item>
    /// <item>{ itemIds: [...], percent: -10 } to change every current price for those items.</item>
    /// </list>
    /// Percent changes round the NEW price to 2 decimals. Everything is atomic.
    /// </summary>
    [HttpPost("bulk")]
    [Authorize(Roles = Roles.PriceWriteRoles)]
    public async Task<IActionResult> Bulk(JsonElement body, CancellationToken ct)
    {
        if (body.ValueKind == JsonValueKind.Array)
            return await SetExplicit(body, ct);

        if (body.ValueKind != JsonValueKind.Object)
            return ApiErrorResults.BadRequest(
                "validation_error",
                "Send a list of prices or { itemIds, percent }.",
                "prices");

        if (body.TryGetProperty("prices", out _))
            return await SetExplicit(body, ct);

        if (!body.TryGetProperty("itemIds", out var itemIdsElement)
            || itemIdsElement.ValueKind != JsonValueKind.Array)
        {
            return ApiErrorResults.BadRequest(
                "validation_error",
                "Send a list of prices or { itemIds, percent }.",
                "itemIds");
        }
        if (!body.TryGetProperty("percent", out var percentElement)
            || !percentElement.TryGetDecimal(out var percent))
        {
            return ApiErrorResults.BadRequest(
                "validation_error", "percent is required for a bulk change.", "percent");
        }

        var itemIds = itemIdsElement.Deserialize<List<Guid>>(JsonOptions) ?? new();
        itemIds = itemIds.Distinct().ToList();
        if (itemIds.Count == 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "At least one itemId is required.", "itemIds");

        var items = await _db.Items
            .Where(i => itemIds.Contains(i.Id))
            .ToDictionaryAsync(i => i.Id, ct);
        var missing = itemIds.Where(id => !items.ContainsKey(id)).ToList();
        if (missing.Count > 0)
            return ApiErrorResults.BadRequest(
                "item_not_found",
                $"Unknown item(s) for this business: {string.Join(", ", missing)}.",
                "itemIds");

        var current = await _db.ItemPrices
            .Where(p => itemIds.Contains(p.ItemId))
            .OrderBy(p => p.ItemId)
            .ThenBy(p => p.UnitName)
            .ToListAsync(ct);

        var changes = new List<(Item Item, string UnitName, decimal OldPrice, decimal NewPrice)>();
        foreach (var price in current)
        {
            var newPrice = Math.Round(
                price.Price * (1 + percent / 100m), 2, MidpointRounding.AwayFromZero);
            if (newPrice < 0)
                return ApiErrorResults.BadRequest(
                    "validation_error",
                    $"The change would make '{price.UnitName}' price negative.",
                    "percent");

            changes.Add((items[price.ItemId], price.UnitName, price.Price, newPrice));
        }

        if (changes.Count == 0)
            return Ok(new { updated = 0, prices = Array.Empty<object>() });

        var userId = User.GetUserId();
        var now = DateTime.UtcNow;

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        foreach (var change in changes)
            await PriceList.SetAsync(
                _db, change.Item, change.UnitName, change.NewPrice, userId, now, ct);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(new
        {
            updated = changes.Count,
            prices = changes.Select(c => new
            {
                itemId = c.Item.Id,
                c.UnitName,
                oldPrice = c.OldPrice,
                newPrice = c.NewPrice
            }).ToList()
        });
    }

    private async Task<IActionResult> SetExplicit(JsonElement body, CancellationToken ct)
    {
        var entries = body.ValueKind == JsonValueKind.Array
            ? body.Deserialize<List<BulkPriceEntryRequest>>(JsonOptions)
            : body.TryGetProperty("prices", out var pricesElement)
                ? pricesElement.Deserialize<List<BulkPriceEntryRequest>>(JsonOptions)
                : null;

        if (entries is null || entries.Count == 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "At least one price is required.", "prices");

        var seen = new HashSet<(Guid, string)>();
        var itemIds = entries.Select(e => e.ItemId).Distinct().ToList();
        var items = await _db.Items
            .Where(i => itemIds.Contains(i.Id))
            .ToDictionaryAsync(i => i.Id, ct);
        var missing = itemIds.Where(id => !items.ContainsKey(id)).ToList();
        if (missing.Count > 0)
            return ApiErrorResults.BadRequest(
                "item_not_found",
                $"Unknown item(s) for this business: {string.Join(", ", missing)}.",
                "prices");

        var planned = new List<(Item Item, string UnitName, decimal Price)>();
        foreach (var entry in entries)
        {
            var item = items[entry.ItemId];
            var unitName = PriceList.CanonicalUnit(item, entry.UnitName);
            if (unitName is null)
                return ApiErrorResults.BadRequest(
                    "invalid_unit",
                    $"Item '{item.Name}' has no unit '{entry.UnitName}'.",
                    "prices");
            if (entry.Price < 0)
                return ApiErrorResults.BadRequest(
                    "validation_error", "Price cannot be negative.", "prices");
            if (!seen.Add((item.Id, unitName)))
                return ApiErrorResults.BadRequest(
                    "validation_error",
                    $"Item '{item.Name}' unit '{unitName}' is listed more than once.",
                    "prices");

            planned.Add((item, unitName, PriceList.RoundPrice(entry.Price)));
        }

        var userId = User.GetUserId();
        var now = DateTime.UtcNow;

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        foreach (var entry in planned)
            await PriceList.SetAsync(
                _db, entry.Item, entry.UnitName, entry.Price, userId, now, ct);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(new
        {
            updated = planned.Count,
            prices = planned.Select(p => new
            {
                itemId = p.Item.Id,
                p.UnitName,
                p.Price
            }).ToList()
        });
    }

    private static List<PriceEntryRequest>? ReadEntries(JsonElement body)
    {
        if (body.ValueKind == JsonValueKind.Array)
            return body.Deserialize<List<PriceEntryRequest>>(JsonOptions);

        if (body.ValueKind == JsonValueKind.Object
            && body.TryGetProperty("prices", out var pricesElement))
        {
            return pricesElement.Deserialize<List<PriceEntryRequest>>(JsonOptions);
        }

        return null;
    }
}
