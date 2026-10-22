using Microsoft.EntityFrameworkCore;
using Stockbook.Application.Abstractions;
using Stockbook.Domain.Entities;

namespace Stockbook.Infrastructure.Persistence;

public class AppDbContext : DbContext
{
    private readonly ITenantProvider _tenant;

    public AppDbContext(DbContextOptions<AppDbContext> options, ITenantProvider tenant) : base(options)
    {
        _tenant = tenant;
    }

    public DbSet<Business> Businesses => Set<Business>();
    public DbSet<Item> Items => Set<Item>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<Payment> Payments => Set<Payment>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        // Multi-tenancy: every query on these tables is automatically scoped to the current business.
        b.Entity<Item>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<StockMovement>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<Customer>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<Invoice>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<Payment>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);

        b.Entity<Item>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.BaseUnit).HasMaxLength(20).IsRequired();
            e.Property(x => x.ReorderLevel).HasPrecision(18, 3);
            e.OwnsMany(x => x.Conversions, c =>
            {
                c.Property(x => x.UnitName).HasMaxLength(20).IsRequired();
                c.Property(x => x.FactorToBase).HasPrecision(18, 6);
            });
            e.HasIndex(x => new { x.BusinessId, x.Name });
        });

        b.Entity<StockMovement>(e =>
        {
            e.Property(x => x.Quantity).HasPrecision(18, 3);
            e.Property(x => x.Reason).HasMaxLength(500);
            e.HasIndex(x => new { x.BusinessId, x.ItemId, x.OccurredAt });
        });

        b.Entity<Customer>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.CreditLimit).HasPrecision(18, 2);
        });

        b.Entity<Invoice>(e =>
        {
            e.Property(x => x.Number).HasMaxLength(50).IsRequired();
            e.Ignore(x => x.Total);
            e.OwnsMany(x => x.Lines, l =>
            {
                l.Property(x => x.Quantity).HasPrecision(18, 3);
                l.Property(x => x.UnitPrice).HasPrecision(18, 2);
                l.Ignore(x => x.Total);
            });
            e.HasIndex(x => new { x.BusinessId, x.Number }).IsUnique();
        });

        b.Entity<Payment>(e =>
        {
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.Property(x => x.Reference).HasMaxLength(100);
        });
    }

    // Every overload is overridden, so no save path can skip the tenant stamp.
    public override int SaveChanges() => SaveChanges(acceptAllChangesOnSuccess: true);

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        StampTenant();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(CancellationToken ct = default) =>
        SaveChangesAsync(acceptAllChangesOnSuccess: true, ct);

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken ct = default)
    {
        StampTenant();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, ct);
    }

    /// <summary>Stamp the tenant on every new row so application code can't forget it.</summary>
    private void StampTenant()
    {
        foreach (var entry in ChangeTracker.Entries<TenantEntity>().Where(e => e.State == EntityState.Added))
            entry.Entity.BusinessId = _tenant.BusinessId;
    }
}
