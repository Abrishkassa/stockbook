namespace Stockbook.Domain.Entities;

/// <summary>
/// The current selling price of one item in one selling unit (or in the base unit).
/// One row per (business, item, unit); history is kept separately so changing a price
/// never destroys what was charged before.
/// </summary>
public class ItemPrice : TenantEntity
{
    public Guid ItemId { get; set; }

    /// <summary>The exact selling unit name, including the base unit itself.</summary>
    public string UnitName { get; set; } = "";

    /// <summary>Price per <see cref="UnitName"/>, in ETB (4 decimals).</summary>
    public decimal Price { get; set; }

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public Guid? UpdatedByUserId { get; set; }
}

/// <summary>An append-only audit row for every price write. Rows are never edited.</summary>
public class ItemPriceHistory : TenantEntity
{
    public Guid ItemId { get; set; }
    public string UnitName { get; set; } = "";

    /// <summary>Null when this was the first price for the unit.</summary>
    public decimal? OldPrice { get; set; }

    public decimal NewPrice { get; set; }
    public DateTime ChangedAt { get; set; } = DateTime.UtcNow;
    public Guid? ChangedByUserId { get; set; }
}
