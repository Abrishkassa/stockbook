using Stockbook.Domain.Entities;

namespace Stockbook.Domain.Services;

public record BinCardEntry(
    DateTime Date,
    MovementType Type,
    decimal Change,
    decimal RunningBalance,
    string? Reason,
    string? SupplierName,
    string? DocumentRef);

public static class StockCalculator
{
    /// <summary>Stock balance per item = sum of all signed movements.</summary>
    public static Dictionary<Guid, decimal> Balances(IEnumerable<StockMovement> movements) =>
        movements.GroupBy(m => m.ItemId).ToDictionary(g => g.Key, g => g.Sum(m => m.Quantity));

    /// <summary>
    /// A reorder level of 0 means "no warning configured". Without the first check, every item
    /// with no movements would have balance 0 and be reported as low stock.
    /// </summary>
    public static bool IsLowStock(decimal balance, decimal reorderLevel) =>
        reorderLevel > 0 && balance <= reorderLevel;

    /// <summary>The bin card for one item: every movement in time order with a running balance.</summary>
    public static List<BinCardEntry> BinCard(IEnumerable<StockMovement> movementsForItem)
    {
        var result = new List<BinCardEntry>();
        decimal running = 0;
        foreach (var m in movementsForItem.OrderBy(m => m.OccurredAt))
        {
            running += m.Quantity;
            result.Add(new BinCardEntry(
                m.OccurredAt, m.Type, m.Quantity, running, m.Reason,
                m.SupplierName, m.DocumentRef));
        }
        return result;
    }
}
