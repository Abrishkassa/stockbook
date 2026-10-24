using Microsoft.EntityFrameworkCore;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Auth;

/// <summary>
/// Looks up only the display name for audit user ids. The API deliberately does not return
/// emails, roles or other user data just because a row records who created it.
/// </summary>
public static class UserDisplayNames
{
    public static async Task<string?> FindAsync(
        AppDbContext db, Guid businessId, Guid? userId, CancellationToken ct)
    {
        if (userId is null) return null;

        return await db.Users.AsNoTracking()
            .Where(u => u.BusinessId == businessId && u.Id == userId)
            .Select(u => u.DisplayName)
            .FirstOrDefaultAsync(ct);
    }

    public static async Task<Dictionary<Guid, string>> LoadAsync(
        AppDbContext db, Guid businessId, IEnumerable<Guid?> userIds, CancellationToken ct)
    {
        var ids = userIds
            .Where(id => id is not null)
            .Select(id => id!.Value)
            .Distinct()
            .ToList();

        if (ids.Count == 0) return new Dictionary<Guid, string>();

        return await db.Users.AsNoTracking()
            .Where(u => u.BusinessId == businessId && ids.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.DisplayName, ct);
    }
}
