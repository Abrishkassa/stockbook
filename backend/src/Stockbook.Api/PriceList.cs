using Microsoft.EntityFrameworkCore;
using Stockbook.Domain.Entities;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api;

/// <summary>
/// One place that normalises unit names and writes a current price plus its audit row.
/// Callers own the surrounding transaction and validation; this only stages changes.
/// </summary>
internal static class PriceList
{
    /// <summary>
    /// Map any casing of the base unit or a selling unit back to the item's stored name.
    /// Null means the unit belongs to neither.
    /// </summary>
    public static string? CanonicalUnit(Item item, string? unitName)
    {
        if (string.IsNullOrWhiteSpace(unitName)) return null;

        var trimmed = unitName.Trim();
        if (string.Equals(trimmed, item.BaseUnit, StringComparison.OrdinalIgnoreCase))
            return item.BaseUnit;

        return item.Conversions
            .FirstOrDefault(c => string.Equals(
                c.UnitName, trimmed, StringComparison.OrdinalIgnoreCase))
            ?.UnitName;
    }

    public static decimal RoundPrice(decimal price) =>
        Math.Round(price, 4, MidpointRounding.AwayFromZero);

    /// <summary>
    /// Upsert the current price and append history. The old price is recorded even when
    /// the new price is identical, because every write is an auditable event.
    /// </summary>
    public static async Task SetAsync(
        AppDbContext db,
        Item item,
        string unitName,
        decimal price,
        Guid? userId,
        DateTime now,
        CancellationToken ct)
    {
        var rounded = RoundPrice(price);
        var current = db.ItemPrices.Local
                          .FirstOrDefault(p => p.ItemId == item.Id && p.UnitName == unitName)
                      ?? await db.ItemPrices
                          .FirstOrDefaultAsync(p => p.ItemId == item.Id && p.UnitName == unitName, ct);

        var oldPrice = current?.Price;
        if (current is null)
        {
            current = new ItemPrice
            {
                ItemId = item.Id,
                UnitName = unitName,
                Price = rounded,
                UpdatedAt = now,
                UpdatedByUserId = userId
            };
            db.ItemPrices.Add(current);
        }
        else
        {
            current.Price = rounded;
            current.UpdatedAt = now;
            current.UpdatedByUserId = userId;
        }

        db.ItemPriceHistories.Add(new ItemPriceHistory
        {
            ItemId = item.Id,
            UnitName = unitName,
            OldPrice = oldPrice,
            NewPrice = rounded,
            ChangedAt = now,
            ChangedByUserId = userId
        });
    }
}
