using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Stockbook.Application.Abstractions;
using Stockbook.Domain.Entities;

namespace Stockbook.Infrastructure.Persistence;

public class AppDbContext : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>
{
    private readonly ITenantProvider _tenant;

    public AppDbContext(DbContextOptions<AppDbContext> options, ITenantProvider tenant) : base(options)
    {
        _tenant = tenant;
    }

    public DbSet<Business> Businesses => Set<Business>();
    public DbSet<Item> Items => Set<Item>();
    public DbSet<ItemPrice> ItemPrices => Set<ItemPrice>();
    public DbSet<ItemPriceHistory> ItemPriceHistories => Set<ItemPriceHistory>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<ReceivingAccount> ReceivingAccounts => Set<ReceivingAccount>();
    public DbSet<DailySubmission> DailySubmissions => Set<DailySubmission>();
    public DbSet<InvoiceSequence> InvoiceSequences => Set<InvoiceSequence>();
    public DbSet<IdempotencyRecord> IdempotencyKeys => Set<IdempotencyRecord>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);   // Identity's own tables (users, roles, tokens)

        // A user always belongs to one business, and a business with users cannot be deleted.
        b.Entity<AppUser>(e =>
        {
            e.Property(x => x.DisplayName).HasMaxLength(100).IsRequired();
            // Existing rows become active; a migration must never silently deactivate users.
            e.Property(x => x.IsActive).HasDefaultValue(true);
            e.HasOne<Business>().WithMany()
                .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.BusinessId);
        });

        // Multi-tenancy: every query on these tables is automatically scoped to the current business.
        b.Entity<Item>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<ItemPrice>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<ItemPriceHistory>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<StockMovement>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<Customer>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<Invoice>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<Payment>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<ReceivingAccount>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<DailySubmission>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<InvoiceSequence>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);
        b.Entity<IdempotencyRecord>().HasQueryFilter(e => e.BusinessId == _tenant.BusinessId);

        // Referential integrity. Restrict means "refuse the delete" instead of cascading:
        // losing stock history or money rows because someone deleted a customer would be
        // unrecoverable. BusinessId is a real FK too, so rows cannot point at a tenant
        // that does not exist.
        b.Entity<Item>().HasOne<Business>().WithMany()
            .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<ItemPrice>().HasOne<Business>().WithMany()
            .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<ItemPriceHistory>().HasOne<Business>().WithMany()
            .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<StockMovement>().HasOne<Business>().WithMany()
            .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Customer>().HasOne<Business>().WithMany()
            .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Invoice>().HasOne<Business>().WithMany()
            .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Payment>().HasOne<Business>().WithMany()
            .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<ReceivingAccount>().HasOne<Business>().WithMany()
            .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<DailySubmission>().HasOne<Business>().WithMany()
            .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<IdempotencyRecord>().HasOne<Business>().WithMany()
            .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);

        b.Entity<StockMovement>().HasOne<Item>().WithMany()
            .HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<ItemPrice>().HasOne<Item>().WithMany()
            .HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<ItemPriceHistory>().HasOne<Item>().WithMany()
            .HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<StockMovement>().HasOne<Invoice>().WithMany()
            .HasForeignKey(x => x.InvoiceId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Invoice>().HasOne<Customer>().WithMany()
            .HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Payment>().HasOne<Customer>().WithMany()
            .HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Invoice>().HasOne<ReceivingAccount>().WithMany()
            .HasForeignKey(x => x.ReceivingAccountId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Payment>().HasOne<ReceivingAccount>().WithMany()
            .HasForeignKey(x => x.ReceivingAccountId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Invoice>().HasOne<DailySubmission>().WithMany()
            .HasForeignKey(x => x.SubmissionId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Payment>().HasOne<DailySubmission>().WithMany()
            .HasForeignKey(x => x.SubmissionId).OnDelete(DeleteBehavior.Restrict);

        b.Entity<Item>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.BaseUnit).HasMaxLength(20).IsRequired();
            e.Property(x => x.ReorderLevel).HasPrecision(18, 3);
            e.Property(x => x.AverageCostPerBase).HasPrecision(18, 6);
            e.Property(x => x.LastCostPerBase).HasPrecision(18, 6);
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
            e.Property(x => x.SupplierName).HasMaxLength(200);
            e.Property(x => x.DocumentRef).HasMaxLength(100);
            e.Property(x => x.UnitCost).HasPrecision(18, 6);
            e.HasIndex(x => new { x.BusinessId, x.ItemId, x.OccurredAt });
            e.HasIndex(x => new { x.BusinessId, x.OccurredAt });
        });

        b.Entity<ItemPrice>(e =>
        {
            e.Property(x => x.UnitName).HasMaxLength(20).IsRequired();
            e.Property(x => x.Price).HasPrecision(18, 4);
            e.HasIndex(x => new { x.BusinessId, x.ItemId, x.UnitName }).IsUnique();
            e.HasIndex(x => new { x.BusinessId, x.ItemId });
        });

        b.Entity<ItemPriceHistory>(e =>
        {
            e.Property(x => x.UnitName).HasMaxLength(20).IsRequired();
            e.Property(x => x.OldPrice).HasPrecision(18, 4);
            e.Property(x => x.NewPrice).HasPrecision(18, 4);
            e.HasIndex(x => new { x.BusinessId, x.ItemId, x.ChangedAt });
        });

        b.Entity<Customer>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.CreditLimit).HasPrecision(18, 2);
        });

        b.Entity<Invoice>(e =>
        {
            e.Property(x => x.Number).HasMaxLength(50).IsRequired();
            e.Property(x => x.Method).HasColumnName("PaymentMethod");
            e.Property(x => x.PaymentReference).HasMaxLength(100);
            e.Property(x => x.VoidReason).HasMaxLength(500);
            e.Ignore(x => x.Total);
            e.Ignore(x => x.IsVoided);
            e.OwnsMany(x => x.Lines, l =>
            {
                l.Property(x => x.UnitName).HasMaxLength(20).IsRequired();
                l.Property(x => x.Quantity).HasPrecision(18, 3);
                l.Property(x => x.UnitPrice).HasPrecision(18, 4);
                l.Property(x => x.FactorToBase).HasPrecision(18, 6);
                l.Property(x => x.BaseQuantity).HasPrecision(18, 3);
                l.Property(x => x.LineTotal).HasPrecision(18, 2);
                l.Property(x => x.CostPerBaseUnit).HasPrecision(18, 6);
                l.Property(x => x.LineCost).HasPrecision(18, 2);
                // Without this, an invoice line could reference an item id that never existed.
                l.HasOne<Item>().WithMany()
                    .HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
            });
            e.HasIndex(x => new { x.BusinessId, x.Number }).IsUnique();
            e.HasIndex(x => new { x.BusinessId, x.IssuedAt });
            e.HasIndex(x => new { x.BusinessId, x.CustomerId, x.IssuedAt });
            e.HasIndex(x => new { x.BusinessId, x.SubmissionId });
        });

        b.Entity<Payment>(e =>
        {
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.Property(x => x.Reference).HasMaxLength(100);
            e.Property(x => x.VoidReason).HasMaxLength(500);
            e.Ignore(x => x.IsVoided);
            e.HasIndex(x => new { x.BusinessId, x.ReceivedAt });
            e.HasIndex(x => new { x.BusinessId, x.CustomerId, x.ReceivedAt });
            e.HasIndex(x => new { x.BusinessId, x.SubmissionId });
        });

        b.Entity<ReceivingAccount>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.AccountNumber).HasMaxLength(100).IsRequired();
            e.Property(x => x.HolderName).HasMaxLength(200);
            e.HasIndex(x => new { x.BusinessId, x.IsActive, x.Name });
        });

        b.Entity<DailySubmission>(e =>
        {
            e.Property(x => x.ExpectedCash).HasPrecision(18, 2);
            e.Property(x => x.DeclaredCash).HasPrecision(18, 2);
            e.Property(x => x.Difference).HasPrecision(18, 2);
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => new { x.BusinessId, x.SubmittedAt });
            e.HasIndex(x => new { x.BusinessId, x.UserId, x.SubmittedAt });
        });

        b.Entity<IdempotencyRecord>(e =>
        {
            e.ToTable("IdempotencyKeys");
            e.Property(x => x.Operation).HasMaxLength(40).IsRequired();
            e.Property(x => x.Key).HasMaxLength(100).IsRequired();
            e.Property(x => x.RequestHash).HasMaxLength(64).IsRequired();
            e.Property(x => x.ResponseJson).IsRequired();
            e.HasIndex(x => new { x.BusinessId, x.Operation, x.Key })
                .IsUnique()
                .HasDatabaseName(IdempotencyRecord.UniqueIndexName);
            e.HasIndex(x => x.CreatedAt);
        });

        b.Entity<InvoiceSequence>(e =>
        {
            // BusinessId is the key: exactly one counter row per business.
            e.HasKey(x => x.BusinessId);
            e.HasOne<Business>().WithMany()
                .HasForeignKey(x => x.BusinessId).OnDelete(DeleteBehavior.Restrict);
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
