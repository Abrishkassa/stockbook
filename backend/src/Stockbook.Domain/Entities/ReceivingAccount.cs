namespace Stockbook.Domain.Entities;

public enum ReceivingAccountType { Bank = 1, MobileMoney = 2 }

/// <summary>
/// A bank account or mobile-money wallet that money is paid into. Accounts are never
/// deleted: deactivating one keeps old invoices and payments explainable.
/// </summary>
public class ReceivingAccount : TenantEntity
{
    public string Name { get; set; } = "";
    public string AccountNumber { get; set; } = "";
    public string? HolderName { get; set; }
    public ReceivingAccountType Type { get; set; }
    public bool IsActive { get; set; } = true;
}
