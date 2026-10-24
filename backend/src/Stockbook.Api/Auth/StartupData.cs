using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Stockbook.Domain.Entities;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Auth;

/// <summary>
/// Startup work that must happen before the first request: roles, the Development login,
/// and (only when the database has no users at all) the first production owner.
/// </summary>
public static class StartupData
{
    private const string DevEmail = "owner@dev.local";
    private const string DevPassword = "Dev-Password-123!";
    private static readonly Guid DevBusinessId =
        Guid.Parse("00000000-0000-0000-0000-000000000001");

    public static async Task InitializeAsync(
        IServiceProvider services,
        IHostEnvironment environment,
        IConfiguration configuration,
        ILogger logger)
    {
        using var scope = services.CreateScope();
        try
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            // Integration tests create a throwaway database; applying migrations here means
            // the tests exercise the real startup path. Production never auto-migrates.
            if (environment.IsEnvironment("Testing"))
                await db.Database.MigrateAsync();

            await EnsureRoles(scope.ServiceProvider);

            if (environment.IsDevelopment())
                await SeedDevelopment(scope.ServiceProvider, db, logger);
            else if (!environment.IsEnvironment("Testing"))
                await BootstrapFirstOwner(scope.ServiceProvider, db, configuration, logger);
        }
        catch (Exception ex) when (environment.IsDevelopment())
        {
            // Keep the old developer experience: an unmigrated dev database still starts the
            // API and logs a warning instead of blocking Swagger.
            logger.LogWarning(ex, "Startup seed skipped - are the EF migrations applied?");
        }
    }

    private static async Task EnsureRoles(IServiceProvider services)
    {
        var roles = services.GetRequiredService<RoleManager<IdentityRole<Guid>>>();
        foreach (var name in Roles.All)
        {
            if (await roles.RoleExistsAsync(name)) continue;

            var created = await roles.CreateAsync(new IdentityRole<Guid>(name) { Id = Guid.NewGuid() });
            if (!created.Succeeded)
                throw new InvalidOperationException(
                    $"Could not create role '{name}': {string.Join("; ", created.Errors.Select(e => e.Description))}");
        }
    }

    private static async Task SeedDevelopment(
        IServiceProvider services, AppDbContext db, ILogger logger)
    {
        await db.Database.ExecuteSqlRawAsync("""
            INSERT INTO "Businesses" ("Id", "Name", "CreatedAt")
            VALUES ('00000000-0000-0000-0000-000000000001', 'Dev Distributor', now())
            ON CONFLICT ("Id") DO NOTHING;
            """);

        var users = services.GetRequiredService<UserManager<AppUser>>();
        if (await users.FindByEmailAsync(DevEmail) is null)
        {
            var user = new AppUser
            {
                UserName = DevEmail,
                Email = DevEmail,
                EmailConfirmed = true,
                DisplayName = "Dev Owner",
                BusinessId = DevBusinessId,
                IsActive = true
            };

            var result = await users.CreateAsync(user, DevPassword);
            if (result.Succeeded)
            {
                // No password in logs.
                logger.LogInformation("Dev login ready: {Email}", DevEmail);
            }
            else
            {
                logger.LogWarning("Dev user not created: {Errors}",
                    string.Join("; ", result.Errors.Select(e => e.Description)));
            }
        }

        // Development only: existing users from before roles were introduced still need to
        // be usable. Production deliberately does NOT do this; a role-less user gets 403.
        foreach (var user in await users.Users.ToListAsync())
        {
            if ((await users.GetRolesAsync(user)).Count > 0) continue;

            var added = await users.AddToRoleAsync(user, Roles.Owner);
            if (added.Succeeded)
                logger.LogInformation("Assigned Owner to role-less dev user {Email}", user.Email);
            else
                logger.LogWarning("Could not assign Owner to {Email}: {Errors}",
                    user.Email, string.Join("; ", added.Errors.Select(e => e.Description)));
        }
    }

    private static async Task BootstrapFirstOwner(
        IServiceProvider services,
        AppDbContext db,
        IConfiguration configuration,
        ILogger logger)
    {
        if (await db.Users.AnyAsync())
        {
            logger.LogInformation("Bootstrap skipped: at least one user already exists.");
            return;
        }

        var email = configuration["Bootstrap:Email"]?.Trim();
        var password = configuration["Bootstrap:Password"];
        var businessName = configuration["Bootstrap:BusinessName"]?.Trim();

        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
        {
            logger.LogInformation(
                "Bootstrap skipped: set Bootstrap:Email and Bootstrap:Password to create the first owner.");
            return;
        }

        if (string.IsNullOrWhiteSpace(businessName))
            throw new InvalidOperationException(
                "Bootstrap:BusinessName is required when bootstrapping the first owner.");

        var business = new Business { Name = businessName };
        db.Businesses.Add(business);
        await db.SaveChangesAsync();

        var users = services.GetRequiredService<UserManager<AppUser>>();
        var user = new AppUser
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            DisplayName = "Owner",
            BusinessId = business.Id,
            IsActive = true
        };

        var created = await users.CreateAsync(user, password);
        if (!created.Succeeded)
        {
            // Do not leave an empty business behind after a failed first-owner creation.
            db.Businesses.Remove(business);
            await db.SaveChangesAsync();
            throw new InvalidOperationException(
                $"Could not create the bootstrap owner: {string.Join("; ", created.Errors.Select(e => e.Description))}");
        }

        var role = await users.AddToRoleAsync(user, Roles.Owner);
        if (!role.Succeeded)
        {
            // Best effort cleanup so the next start can bootstrap again instead of finding a
            // role-less user and skipping forever.
            await users.DeleteAsync(user);
            db.Businesses.Remove(business);
            await db.SaveChangesAsync();
            throw new InvalidOperationException(
                $"Could not assign Owner to the bootstrap user: {string.Join("; ", role.Errors.Select(e => e.Description))}");
        }

        // Log identity only. The password is never written anywhere.
        logger.LogInformation("Created bootstrap owner {Email} for business {BusinessName}",
            email, businessName);
    }
}
