using Stockbook.Domain.Entities;

namespace Stockbook.Domain.Services;

/// <summary>
/// Weighted-average costing. Every quantity is in the item's BASE unit and every cost is
/// per base unit. All rounding is half away from zero:
/// <list type="bullet">
/// <item>stored averages keep 6 decimals;</item>
/// <item>money (line cost) keeps 2 decimals.</item>
/// </list>
/// No floating point is used anywhere.
/// </summary>
public static class AverageCost
{
    public const int CostDecimals = 6;
    public const int MoneyDecimals = 2;

    /// <summary>
    /// One receipt against the current stock. A first receipt, or a receipt when the shelf
    /// is empty, replaces the average instead of blending with an old cost. This is the only
    /// place the weighted-average formula lives.
    /// </summary>
    public static decimal? Apply(
        decimal onHandBase,
        decimal? currentAverage,
        decimal receivedBase,
        decimal receivedCostPerBase)
    {
        if (receivedBase <= 0)
            throw new ArgumentOutOfRangeException(
                nameof(receivedBase), "Received quantity must be positive.");
        if (receivedCostPerBase < 0)
            throw new ArgumentOutOfRangeException(
                nameof(receivedCostPerBase), "Received cost cannot be negative.");

        var receivedCost = RoundCost(receivedCostPerBase);
        if (onHandBase <= 0 || currentAverage is null)
            return receivedCost;

        var totalValue = onHandBase * currentAverage.Value + receivedBase * receivedCost;
        return RoundCost(totalValue / (onHandBase + receivedBase));
    }

    /// <summary>
    /// Recompute an item's average from its whole movement ledger, in OccurredAt/Id order.
    /// Only received movements that carry a cost affect the average. A receipt without a
    /// cost (cost pending) and every sale, adjustment or void reversal only move on-hand.
    /// </summary>
    public static decimal? Replay(IEnumerable<StockMovement> orderedMovements)
    {
        ArgumentNullException.ThrowIfNull(orderedMovements);

        decimal onHand = 0;
        decimal? average = null;

        foreach (var movement in orderedMovements
                     .OrderBy(m => m.OccurredAt)
                     .ThenBy(m => m.Id))
        {
            if (movement.Type == MovementType.Received && movement.UnitCost is { } cost)
                average = Apply(onHand, average, movement.Quantity, cost);

            // Every movement changes on-hand. Only a costed receipt changes the average.
            onHand += movement.Quantity;
        }

        return average;
    }

    /// <summary>Cost of a sale line: base quantity times cost per base unit, in cents.</summary>
    public static decimal LineCost(decimal baseQuantity, decimal costPerBaseUnit) =>
        RoundMoney(baseQuantity * costPerBaseUnit);

    public static decimal RoundCost(decimal value) =>
        Math.Round(value, CostDecimals, MidpointRounding.AwayFromZero);

    public static decimal RoundMoney(decimal value) =>
        Math.Round(value, MoneyDecimals, MidpointRounding.AwayFromZero);
}
