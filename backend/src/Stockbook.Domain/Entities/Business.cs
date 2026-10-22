namespace Stockbook.Domain.Entities;

/// <summary>A customer of Stockbook: one distributor company (the tenant).</summary>
public class Business : Entity
{
    public string Name { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
