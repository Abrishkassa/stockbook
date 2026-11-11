using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;

namespace Stockbook.Tests;

public class AverageCostTests
{
    private static readonly Guid ItemId = Guid.NewGuid();
    private static readonly DateTime Noon = new(2026, 11, 1, 12, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Apply_blends_100_at_10_with_50_at_16_into_12()
    {
        var average = AverageCost.Apply(
            onHandBase: 100, currentAverage: 10, receivedBase: 50, receivedCostPerBase: 16);

        Assert.Equal(12m, average);
    }

    [Fact]
    public void First_receipt_sets_the_average()
    {
        Assert.Equal(13m, AverageCost.Apply(0, null, 40, 13));
    }

    [Fact]
    public void Receipt_when_on_hand_is_zero_resets_the_average()
    {
        Assert.Equal(21.5m, AverageCost.Apply(0, 10, 5, 21.5m));
        Assert.Equal(21.5m, AverageCost.Apply(-2, 10, 5, 21.5m));
    }

    [Fact]
    public void Receipt_without_a_cost_only_adds_to_on_hand()
    {
        var movements = new[]
        {
            Received(100, 10, day: 0),
            Received(50, null, day: 1),
            Received(50, 16, day: 2)
        };

        // The uncosted receipt still raises on-hand, so the next cost blends with 150 units.
        Assert.Equal(11.5m, AverageCost.Replay(movements));
    }

    [Fact]
    public void Sales_adjustments_and_void_reversals_never_change_the_average()
    {
        var movements = new[]
        {
            Received(100, 10, day: 0),
            Movement(MovementType.Sold, -40, day: 1),
            Movement(MovementType.Adjusted, -10, day: 2),
            Movement(MovementType.VoidReversal, 5, day: 3),
            Received(10, 11, day: 4)
        };

        // After 100 at 10, on-hand is 55 when 10 arrive at 11.
        Assert.Equal(10.153846m, AverageCost.Replay(movements));
    }

    [Fact]
    public void Replay_equals_the_incremental_apply_result()
    {
        var movements = new[]
        {
            Received(100, 10, day: 0),
            Received(50, 16, day: 1),
            Movement(MovementType.Sold, -30, day: 2),
            Received(20, 17.25m, day: 3)
        };

        var incremental = AverageCost.Apply(0, null, 100, 10);
        incremental = AverageCost.Apply(100, incremental, 50, 16);
        incremental = AverageCost.Apply(120, incremental, 20, 17.25m);

        Assert.Equal(incremental, AverageCost.Replay(movements));
    }

    [Fact]
    public void Replay_orders_by_occurred_at_then_id()
    {
        var laterButLowerId = Received(50, 16, day: 1);
        var earlierButHigherId = Received(100, 10, day: 0);

        // The later receipt gets a smaller id, but OccurredAt must still win.
        laterButLowerId.Id = Guid.Parse("00000000-0000-0000-0000-000000000001");
        earlierButHigherId.Id = Guid.Parse("00000000-0000-0000-0000-000000000002");

        Assert.Equal(12m, AverageCost.Replay(new[] { laterButLowerId, earlierButHigherId }));
    }

    [Fact]
    public void Completing_a_missing_cost_recomputes_the_average()
    {
        var pending = Received(50, null, day: 1);
        var movements = new[] { Received(100, 10, day: 0), pending };

        Assert.Equal(10m, AverageCost.Replay(movements));

        pending.UnitCost = 16;
        Assert.Equal(12m, AverageCost.Replay(movements));
    }

    [Fact]
    public void Line_cost_rounds_to_cents_half_away_from_zero()
    {
        Assert.Equal(1300m, AverageCost.LineCost(100, 13));
        Assert.Equal(2.35m, AverageCost.LineCost(1, 2.345m));
        Assert.Equal(-2.35m, AverageCost.LineCost(-1, 2.345m));
    }

    private static StockMovement Received(decimal quantity, decimal? cost, int day) =>
        new()
        {
            Id = Guid.NewGuid(),
            ItemId = ItemId,
            Type = MovementType.Received,
            Quantity = quantity,
            UnitCost = cost,
            OccurredAt = Noon.AddDays(day)
        };

    private static StockMovement Movement(MovementType type, decimal quantity, int day) =>
        new()
        {
            Id = Guid.NewGuid(),
            ItemId = ItemId,
            Type = type,
            Quantity = quantity,
            OccurredAt = Noon.AddDays(day)
        };
}
