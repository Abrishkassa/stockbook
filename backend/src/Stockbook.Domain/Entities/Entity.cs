namespace Stockbook.Domain.Entities;

public abstract class Entity
{
    public Guid Id { get; set; } = Guid.NewGuid();
}

/// <summary>Every business-owned row carries the tenant (business) id.</summary>
public abstract class TenantEntity : Entity
{
    public Guid BusinessId { get; set; }
}
