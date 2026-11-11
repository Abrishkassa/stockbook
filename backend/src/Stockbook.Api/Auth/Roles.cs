using System.Security.Claims;

namespace Stockbook.Api.Auth;

/// <summary>
/// The four roles in v1. One user has exactly one role; the role is a claim in the JWT
/// and every business endpoint requires a specific role, so a production user with no
/// role gets 403 everywhere.
/// </summary>
public static class Roles
{
    public const string Owner = "Owner";
    public const string Sales = "Sales";
    public const string Warehouse = "Warehouse";
    public const string Accountant = "Accountant";

    /// <summary>For [Authorize(Roles = ...)] where any staff member is allowed.</summary>
    public const string AllCsv = "Owner,Sales,Warehouse,Accountant";

    public const string OwnerWarehouse = "Owner,Warehouse";
    public const string OwnerSales = "Owner,Sales";
    public const string OwnerAccountant = "Owner,Accountant";
    public const string OwnerSalesAccountant = "Owner,Sales,Accountant";
    public const string OwnerSalesWarehouse = "Owner,Sales,Warehouse";
    public const string OwnerWarehouseAccountant = "Owner,Warehouse,Accountant";

    // One named constant per money-visibility decision. Change a role here, once, and
    // every endpoint and field follows it.
    public const string CostReadRoles = Owner;
    public const string PriceReadRoles = OwnerSalesAccountant;
    public const string PriceWriteRoles = Owner;
    public const string CostWriteRoles = OwnerAccountant;
    public const string ProfitRoles = Owner;

    public static readonly string[] All = { Owner, Sales, Warehouse, Accountant };

    /// <summary>True when the signed-in user has any role in a comma-separated list.</summary>
    public static bool IsIn(ClaimsPrincipal user, string rolesCsv) =>
        rolesCsv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Any(user.IsInRole);

    public static string? Normalize(string? role)
    {
        if (string.IsNullOrWhiteSpace(role)) return null;
        return All.FirstOrDefault(r => string.Equals(r, role.Trim(), StringComparison.OrdinalIgnoreCase));
    }
}
