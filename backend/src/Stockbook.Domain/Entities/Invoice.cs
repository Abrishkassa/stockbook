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

    public decimal Total => Lines.Sum(l => l.Total);
}

public class InvoiceLine
{
    public Guid ItemId { get; set; }
    /// <summary>Quantity in the item's base unit.</summary>
    public decimal Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal Total => Math.Round(Quantity * UnitPrice, 2);
}

public enum PaymentMethod { Cash = 1, BankTransfer = 2, MobileMoney = 3, Cheque = 4 }

public class Payment : TenantEntity
{
    public Guid CustomerId { get; set; }
    public decimal Amount { get; set; }
    public PaymentMethod Method { get; set; }
    public DateTime ReceivedAt { get; set; } = DateTime.UtcNow;
    public string? Reference { get; set; }
}
