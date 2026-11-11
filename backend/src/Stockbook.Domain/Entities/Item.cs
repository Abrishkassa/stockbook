namespace Stockbook.Domain.Entities;

/// <summary>
/// A product. All quantities are stored in the item's base unit
/// (e.g. kg for cement, m2 for tiles, pcs for rebar).
/// Other units (bag, ton, box) convert to the base unit via <see cref="Conversions"/>.
/// </summary>
public class Item : TenantEntity
{
    public string Name { get; set; } = "";
    public string? Sku { get; set; }
    public string BaseUnit { get; set; } = "pcs";
    public decimal ReorderLevel { get; set; }
    public List<UnitConversion> Conversions { get; set; } = new();

    /// <summary>
    /// Weighted average purchase cost per base unit. Null means "no cost known yet".
    /// Owner-only: staff who can see selling prices still never see cost.
    /// </summary>
    public decimal? AverageCostPerBase { get; set; }

    /// <summary>The most recently entered purchase cost per base unit. Null until a cost exists.</summary>
    public decimal? LastCostPerBase { get; set; }

    /// <summary>Convert a quantity entered in <paramref name="unitName"/> to the base unit.</summary>
    public decimal ToBase(decimal quantity, string unitName) => quantity * FactorFor(unitName);

    /// <summary>How many base units one <paramref name="unitName"/> is worth.</summary>
    public decimal FactorFor(string unitName)
    {
        if (string.Equals(unitName, BaseUnit, StringComparison.OrdinalIgnoreCase))
            return 1m;

        var conv = Conversions.FirstOrDefault(c =>
            string.Equals(c.UnitName, unitName, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidOperationException(
                $"Item '{Name}' has no conversion for unit '{unitName}'.");

        return conv.FactorToBase;
    }
}

/// <summary>E.g. UnitName = "bag", FactorToBase = 50 when the base unit is kg.</summary>
public class UnitConversion
{
    public string UnitName { get; set; } = "";
    public decimal FactorToBase { get; set; } = 1;
}
