namespace Stockbook.Domain.Entities;

public class Customer : TenantEntity
{
    public string Name { get; set; } = "";
    public string? Phone { get; set; }
    public decimal? CreditLimit { get; set; }
}
