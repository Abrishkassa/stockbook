namespace Stockbook.Domain.Entities;

public enum InvoiceType { Cash = 1, Credit = 2 }

public class Invoice : TenantEntity
{
    public string Number { get; set; } = "";
    public Guid? CustomerId { get; set; }
    public InvoiceType Type { get; set; }
    public DateTime IssuedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DueDate { get; set; }
    public List<InvoiceLine> Lines { get; set; } = new();

    /// <summary>Cash is the method for an ordinary paid sale. Credit invoices have no method.</summary>
    public PaymentMethod? Method { get; set; }
    public Guid? ReceivingAccountId { get; set; }
    public string? PaymentReference { get; set; }

    /// <summary>Set when the invoice is included in a daily collection submission.</summary>
    public Guid? SubmissionId { get; set; }

    /// <summary>Who created the invoice. No FK: users are never hard-deleted.</summary>
    public Guid? CreatedByUserId { get; set; }

    /// <summary>Set only by the void endpoint. Voided invoices are never edited or deleted.</summary>
    public DateTime? VoidedAt { get; set; }
    public string? VoidReason { get; set; }
    public Guid? VoidedByUserId { get; set; }

    public bool IsVoided => VoidedAt is not null;

    /// <summary>Sum of the stored line totals. Never re-derived from base-unit prices.</summary>
    public decimal Total => Lines.Sum(l => l.LineTotal);
}

/// <summary>
/// One invoice line, stored the way it was agreed with the customer: a quantity in the
/// selling unit (bag, ton, pcs) and a price per that unit. The base-unit conversion is
/// snapshotted here so editing an item's conversions later cannot change history.
/// </summary>
public class InvoiceLine
{
    public Guid ItemId { get; set; }

    /// <summary>Selling unit as entered, e.g. "bag".</summary>
    public string UnitName { get; set; } = "";

    /// <summary>Quantity in <see cref="UnitName"/>, not in the base unit.</summary>
    public decimal Quantity { get; set; }

    /// <summary>Price per <see cref="UnitName"/>, in ETB (4 decimals).</summary>
    public decimal UnitPrice { get; set; }

    /// <summary>Base units per selling unit, copied from the item at sale time.</summary>
    public decimal FactorToBase { get; set; } = 1m;

    /// <summary>Quantity in base units. This is what the stock movement carries.</summary>
    public decimal BaseQuantity { get; set; }

    /// <summary>
    /// The item's weighted average cost per base unit at the moment of sale. Null means the
    /// item had no cost then. Frozen at sale time: later receipts or cost completion must
    /// never rewrite it. Owner-only.
    /// </summary>
    public decimal? CostPerBaseUnit { get; set; }

    /// <summary>
    /// BaseQuantity * CostPerBaseUnit, rounded to cents at sale time. Null when the cost was
    /// unknown. Frozen forever, so profit reports never drift.
    /// </summary>
    public decimal? LineCost { get; set; }

    /// <summary>
    /// Money charged for this line, rounded to cents and stored. Storing it is what keeps
    /// totals exact: converting the price to the base unit first would lose cents
    /// (3 pcs for 1000 ETB is 333.333... per piece).
    /// </summary>
    public decimal LineTotal { get; set; }

    public static InvoiceLine Create(Item item, string unitName, decimal quantity, decimal unitPrice)
    {
        if (quantity <= 0) throw new ArgumentException("Quantity must be positive.");
        if (unitPrice < 0) throw new ArgumentException("Unit price cannot be negative.");
        if (string.IsNullOrWhiteSpace(unitName)) throw new ArgumentException("Unit is required.");

        var factor = item.FactorFor(unitName);
        var price = Math.Round(unitPrice, 4, MidpointRounding.AwayFromZero);

        return new InvoiceLine
        {
            ItemId = item.Id,
            UnitName = unitName.Trim(),
            Quantity = quantity,
            UnitPrice = price,
            FactorToBase = factor,
            // The column is numeric(18,3); rounding here keeps the API response and the
            // ledger identical instead of letting Postgres round behind our back.
            BaseQuantity = Math.Round(quantity * factor, 3, MidpointRounding.AwayFromZero),
            LineTotal = RoundMoney(quantity * price)
        };
    }

    /// <summary>Commercial rounding: 2.345 becomes 2.35, -2.345 becomes -2.35.</summary>
    public static decimal RoundMoney(decimal amount) =>
        Math.Round(amount, 2, MidpointRounding.AwayFromZero);
}

public enum PaymentMethod { Cash = 1, BankTransfer = 2, MobileMoney = 3, Cheque = 4 }

public class Payment : TenantEntity
{
    public Guid CustomerId { get; set; }
    public decimal Amount { get; set; }
    public PaymentMethod Method { get; set; }
    public Guid? ReceivingAccountId { get; set; }
    public DateTime ReceivedAt { get; set; } = DateTime.UtcNow;
    public string? Reference { get; set; }

    /// <summary>Set when the payment is included in a daily collection submission.</summary>
    public Guid? SubmissionId { get; set; }

    /// <summary>Who recorded the payment. No FK: users are never hard-deleted.</summary>
    public Guid? CreatedByUserId { get; set; }

    /// <summary>A void keeps the row so the receipt day's report never changes retroactively.</summary>
    public DateTime? VoidedAt { get; set; }
    public string? VoidReason { get; set; }
    public Guid? VoidedByUserId { get; set; }

    public bool IsVoided => VoidedAt is not null;
}
