namespace Stockbook.Domain.Entities;

public enum MovementType
{
    Received = 1,   // purchase / stock in
    Sold = 2,       // sale / stock out
    Adjusted = 3    // count correction, damage, loss, theft...
}

/// <summary>
/// The stock ledger. Stock balance and the bin card are both derived from these rows,
/// so nothing about stock is ever edited in place.
/// <see cref="Quantity"/> is signed and in the item's base unit.
/// </summary>
public class StockMovement : TenantEntity
{
    public Guid ItemId { get; set; }
    public decimal Quantity { get; set; }
    public MovementType Type { get; set; }
    public string? Reason { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public Guid? InvoiceId { get; set; }
    public DateTime OccurredAt { get; set; } = DateTime.UtcNow;

    public static StockMovement Receive(Guid itemId, decimal baseQuantity, Guid? userId, string? note = null)
    {
        if (baseQuantity <= 0) throw new ArgumentException("Received quantity must be positive.");
        return new StockMovement
        {
            ItemId = itemId, Quantity = baseQuantity, Type = MovementType.Received,
            Reason = note, CreatedByUserId = userId
        };
    }

    public static StockMovement Sell(Guid itemId, decimal baseQuantity, Guid? userId, Guid? invoiceId = null)
    {
        if (baseQuantity <= 0) throw new ArgumentException("Sold quantity must be positive.");
        return new StockMovement
        {
            ItemId = itemId, Quantity = -baseQuantity, Type = MovementType.Sold,
            CreatedByUserId = userId, InvoiceId = invoiceId
        };
    }

    /// <summary>Signed adjustment. A reason is mandatory, which is what makes waste/shrinkage trackable.</summary>
    public static StockMovement Adjust(Guid itemId, decimal signedBaseQuantity, string reason, Guid? userId)
    {
        if (signedBaseQuantity == 0) throw new ArgumentException("Adjustment cannot be zero.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("An adjustment needs a reason.");
        return new StockMovement
        {
            ItemId = itemId, Quantity = signedBaseQuantity, Type = MovementType.Adjusted,
            Reason = reason.Trim(), CreatedByUserId = userId
        };
    }
}
